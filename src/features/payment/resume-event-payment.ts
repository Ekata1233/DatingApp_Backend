import type { Request, Response } from "express";
import { z } from "zod";
import { razorpay, razorpayKeyId } from "./razorpayPayment/razorpay.config";
import { prisma } from "../../prisma/prismaClient";

import { eventPaymentWindowMs } from "./event-payment-window";

const resumeBody = z.object({ bookingId: z.string().uuid() });

function diagnosticText(value: unknown) {
  if (typeof value !== "string") return undefined;
  let text = value;
  for (const secret of [process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET]) {
    if (secret) text = text.split(secret).join("[redacted]");
  }
  return text.replace(/(?:basic|bearer)\s+\S+|\S+@\S+|\d{10,}/gi, "[redacted]")
    .replace(/[\r\n]/g, " ").slice(0, 240);
}

export async function resumeEventPayment(req: Request, res: Response) {
  const fail = (status: number, message: string) =>
    res.status(status).json({ success: false, message });
  const userId = (req as Request & { user?: { id: string } }).user?.id;
  if (!userId) return fail(401, "Unauthorized");
  const body = resumeBody.safeParse(req.body);
  if (!body.success) return fail(400, "Invalid booking ID");

  try {
    const booking = await prisma.eventBooking.findFirst({
      where: {
        id: body.data.bookingId, userId, cancelledAt: null, expiredAt: null,
        status: { in: ["PENDING", "PAYMENT_PENDING"] },
        paymentStatus: { in: ["UNPAID", "PROCESSING"] },
      },
      select: {
        id: true, bookingNumber: true, paymentId: true, totalAmount: true,
        createdAt: true, expiresAt: true, updatedAt: true,
        event: { select: { status: true, isDeleted: true, deletedAt: true } },
        eventDate: { select: {
          status: true, startDateTime: true, isBookingEnabled: true,
          bookingOpensAt: true, bookingClosesAt: true, reactivationId: true,
          reactivation: { select: { status: true } },
        } },
      },
    });
    if (!booking) return fail(404, "Pending booking not found");

    const { event, eventDate: date } = booking;
    if (event.status !== "PUBLISHED" || event.isDeleted || event.deletedAt ||
        date.status !== "SCHEDULED" || !date.isBookingEnabled ||
        (date.bookingOpensAt && date.bookingOpensAt.getTime() > Date.now()) ||
        (date.reactivationId && date.reactivation?.status !== "PUBLISHED")) {
      return fail(409, "Event booking is unavailable");
    }

    // Existing bookings can have a null expiresAt. Retrying never extends the window.
    const expiresAt = new Date(Math.min(
      booking.createdAt.getTime() + eventPaymentWindowMs,
      booking.expiresAt?.getTime() ?? Infinity,
      date.startDateTime.getTime(),
      date.bookingClosesAt?.getTime() ?? Infinity,
    ));
    if (expiresAt.getTime() <= Date.now()) return fail(410, "Payment session expired");

    const payment = await prisma.payment.findFirst({
      where: {
        userId, purpose: "EVENT_BOOKING", referenceId: booking.id,
        ...(booking.paymentId ? { id: booking.paymentId } : {}),
      },
      orderBy: { created_at: "desc" },
      select: { id: true, payment_id: true, status: true, amount: true, currency: true, gatewayResponse: true },
    });
    if (payment?.status !== "PENDING" || !payment.payment_id?.startsWith("order_") ||
        !payment.amount.equals(booking.totalAmount) || !payment.amount.gt(0)) {
      return fail(409, "No resumable payment order for this booking");
    }

    const orderId = payment.payment_id;
    const context = {
      bookingId: booking.id,
      orderSuffix: orderId.slice(-6),
      mode: razorpayKeyId.match(/^rzp_(test|live)_/)?.[1] ?? "unknown",
      keySuffix: razorpayKeyId.slice(-6),
    };
    async function checkGateway<T>(operation: string, call: () => Promise<T>) {
      const start = Date.now();
      try {
        const result = await call();
        console.info("[EVENT PAYMENT RESUME] OK", { ...context, operation, ms: Date.now() - start });
        return result;
      } catch (error) {
        // Never log the SDK error object: its request config may contain credentials.
        const err = error as {
          statusCode?: number; code?: string; message?: string;
          error?: { code?: string; description?: string; reason?: string; field?: string };
        } | null;
        console.error("[EVENT PAYMENT RESUME] FAILED", {
          ...context, operation, ms: Date.now() - start,
          httpStatus: err?.statusCode,
          code: diagnosticText(err?.error?.code ?? err?.code),
          reason: diagnosticText(err?.error?.reason),
          field: diagnosticText(err?.error?.field),
          description: diagnosticText(err?.error?.description ?? err?.message ?? error),
        });
        throw error;
      }
    }
    const lookupOrder = async () => {
      try {
        return await checkGateway("orders.fetch", () => razorpay.orders.fetch(orderId));
      } catch (error) {
        const err = error as { statusCode?: number; error?: { description?: string } } | null;
        if (err?.statusCode !== 400 || !/id provided does not exist/i.test(err.error?.description ?? "")) {
          throw error;
        }

        // Only use the stored receipt to locate a live order, never as proof of payment status.
        const saved = z.object({ id: z.literal(orderId), receipt: z.string().trim().min(1) })
          .safeParse(payment.gatewayResponse);
        if (!saved.success) return null;
        const { receipt } = saved.data;
        const result = await checkGateway("orders.all(receipt)", () => razorpay.orders.all({ receipt }));
        const match = result.items.find(item => item.id === orderId && item.receipt === receipt);
        console.info("[EVENT PAYMENT RESUME] Receipt lookup", { ...context, matched: Boolean(match) });
        return match ?? null;
      }
    };
    const gateway = await Promise.all([
      lookupOrder(),
      checkGateway("orders.fetchPayments", () => razorpay.orders.fetchPayments(orderId)),
    ]).catch(() => null);
    if (!gateway) return fail(502, "Unable to check payment status. Please retry.");
    const [order, attempts] = gateway;
    if (!order) return fail(502, "Razorpay could not verify this order by ID or receipt.");
    console.info("[EVENT PAYMENT RESUME] Payment statuses", {
      ...context,
      orderStatus: order.status,
      orderAttempts: order.attempts,
      attemptStatuses: attempts.items.map(attempt => attempt.status),
    });
    const amount = booking.totalAmount.mul(100).toNumber();
    if (order.status === "paid" || attempts.items.some(p => p.status !== "failed")) {
      return fail(409, "Payment may already be in progress. Check booking status.");
    }
    if (order.id !== orderId || !["created", "attempted"].includes(order.status) ||
        order.attempts !== attempts.items.length || order.currency !== payment.currency ||
        Number(order.amount) !== amount || Number(order.amount_due) !== amount) {
      return fail(409, "Payment order cannot be resumed");
    }

    // A webhook may have completed or cancelled the booking during the gateway calls.
    const [currentBooking, currentPayment] = await Promise.all([
      prisma.eventBooking.findFirst({
        where: { id: booking.id, userId, updatedAt: booking.updatedAt },
        select: { id: true },
      }),
      prisma.payment.findFirst({
        where: { id: payment.id, userId, status: "PENDING", payment_id: orderId },
        select: { id: true },
      }),
    ]);
    if (!currentBooking || !currentPayment) return fail(409, "Payment status changed");
    const remaining = expiresAt.getTime() - Date.now();
    if (remaining <= 0) return fail(410, "Payment session expired");

    return res.status(200).json({
      success: true,
      message: "Payment session resumed successfully",
      data: {
        bookingId: booking.id, bookingNumber: booking.bookingNumber,
        paymentId: payment.id, razorpayOrderId: orderId,
        razorpayKeyId,
        amount, amountInRupees: booking.totalAmount.toNumber(),
        currency: order.currency, expiresAt,
        expiresInSeconds: Math.ceil(remaining / 1000), isRetryPayment: true,
      },
    });
  } catch {
    return fail(500, "Unable to resume event payment");
  }
}
