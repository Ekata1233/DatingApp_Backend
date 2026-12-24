import type { Prisma } from "@prisma/client";
import { razorpay, razorpayKeyId } from "./razorpayPayment/razorpay.config";
import { prisma } from "../../prisma/prismaClient";
import { eventPaymentWindowMs } from "./event-payment-window";

async function isUnpaidOrder(id: string, saved: Prisma.JsonValue, bookingId: string) {
  let order;
  try {
    order = await razorpay.orders.fetch(id);
  } catch (error) {
    const err = error as { statusCode?: number; error?: { description?: string } } | null;
    if (err?.statusCode !== 400 || !/id provided does not exist/i.test(err.error?.description ?? "")) {
      throw error;
    }
    if (!saved || typeof saved !== "object" || Array.isArray(saved) ||
        saved.id !== id || typeof saved.receipt !== "string" || !saved.receipt) return false;

    const receipt = saved.receipt;
    const result = await razorpay.orders.all({ receipt });
    order = result.items.find(item => item.id === id && item.receipt === receipt);
    if (!order) {
      // A missing test order must not hold a sandbox seat indefinitely.
      if (!razorpayKeyId.startsWith("rzp_test_") || result.items.length ||
          saved.status !== "created" || saved.amount_paid !== 0 || saved.attempts !== 0) return false;
      const attempts = await razorpay.orders.fetchPayments(id);
      if (attempts.count !== 0 || attempts.items.length !== 0) return false;
      console.warn("[BOOKING EXPIRY] Missing test order with no attempts", bookingId);
      return true;
    }
  }

  if (order.id !== id || !["created", "attempted"].includes(order.status) ||
      Number(order.amount_paid) !== 0) return false;
  if (order.status === "created" && order.attempts === 0) return true;
  const attempts = await razorpay.orders.fetchPayments(id);
  return attempts.items.length === order.attempts &&
    !attempts.items.some(p => p.status === "authorized" || p.status === "captured");
}

export async function expireUnpaidEventBookings(eventDateId?: string) {
  const now = new Date();
  const due: Prisma.EventBookingWhereInput = {
    eventDateId,
    status: { in: ["PENDING", "PAYMENT_PENDING"] },
    paymentStatus: { in: ["UNPAID", "PROCESSING"] },
    paidAmount: 0,
    cancelledAt: null,
    expiredAt: null,
    OR: [
      { expiresAt: { lte: now } },
      { expiresAt: null, createdAt: { lte: new Date(now.getTime() - eventPaymentWindowMs) } },
    ],
  };

  let lastId: string | undefined;
  do {
    const bookings: { id: string; userId: string; paymentId: string | null }[] =
      await prisma.eventBooking.findMany({
        where: { ...due, ...(lastId ? { id: { gt: lastId } } : {}) },
        select: { id: true, userId: true, paymentId: true },
        orderBy: { id: "asc" },
        take: 50,
      });
    if (!bookings.length) break;
    lastId = bookings[bookings.length - 1].id;

    const payments = await prisma.payment.findMany({
      where: { purpose: "EVENT_BOOKING", referenceId: { in: bookings.map(b => b.id) } },
      select: { id: true, referenceId: true, userId: true, status: true, payment_id: true, gatewayResponse: true },
    });

    for (const booking of bookings) {
      const orders = payments.filter(p => p.referenceId === booking.id);
      if (booking.paymentId && !orders.some(p => p.id === booking.paymentId)) continue;
      if (orders.some(p => p.userId !== booking.userId ||
          p.status === "COMPLETED" || p.status === "REFUNDED")) continue;

      // Never hold a database transaction open while checking the gateway.
      try {
        let unpaid = true;
        for (const payment of orders) {
          if (payment.status === "FAILED" || payment.status === "CANCELLED") continue;
          const id = payment.payment_id;
          if (!id?.startsWith("order_")) { unpaid = false; break; }
          if (!await isUnpaidOrder(id, payment.gatewayResponse, booking.id)) {
            unpaid = false;
            break;
          }
        }
        if (!unpaid) {
          console.warn("[BOOKING EXPIRY] Payment not verified as unpaid", booking.id);
          continue;
        }
      } catch (error) {
        const err = error as { statusCode?: number; error?: { code?: string } } | null;
        console.warn("[BOOKING EXPIRY] Gateway check deferred", booking.id, err?.statusCode, err?.error?.code);
        continue;
      }

      const released = await prisma.$transaction(async tx => {
        const expired = await tx.eventBooking.updateMany({
          where: { ...due, id: booking.id, paymentId: booking.paymentId },
          data: { status: "EXPIRED", expiredAt: now },
        });
        if (!expired.count) return;
        return tx.eventBookingTicket.updateMany({
          where: { bookingId: booking.id, status: "PENDING" },
          data: { status: "EXPIRED" },
        });
      });
      if (released) console.info("[BOOKING EXPIRY] EXPIRED", booking.id, { tickets: released.count });
    }
    if (bookings.length < 50) break;
  } while (lastId);
}
