

// export async function confirmEventBooking(
//   tx: any,
//   payment: any,
// ) {
//   console.log(
//     "========== CONFIRM EVENT BOOKING DEBUG ==========",
//   );

//   console.log(
//     "Payment ID:",
//     payment.id,
//   );

//   console.log(
//     "Payment User ID:",
//     payment.userId,
//   );

//   console.log(
//     "Payment Amount:",
//     payment.amount,
//   );

//   // ==========================================
//   // 1. FIND PENDING BOOKING
//   // ==========================================

//   const booking =
//     await tx.eventBooking.findFirst({
//       where: {
//         userId: payment.userId,

//         status: {
//           in: [
//             EventBookingStatus.PENDING,
//             EventBookingStatus.PAYMENT_PENDING,
//           ],
//         },
//       },

//       orderBy: {
//         createdAt: "desc",
//       },

//       include: {
//         tickets: true,
//       },
//     });

//   if (!booking) {
//     throw new Error(
//       "Event booking not found",
//     );
//   }

//   console.log(
//     "Booking ID:",
//     booking.id,
//   );

//   console.log(
//     "Booking Number:",
//     booking.bookingNumber,
//   );

//   console.log(
//     "Ticket Count:",
//     booking.ticketCount,
//   );

//   // ==========================================
//   // 2. CALCULATE PAYMENT
//   // ==========================================

//   const newPaidAmount =
//     Number(booking.paidAmount) +
//     Number(payment.amount);

//   const totalAmount =
//     Number(booking.totalAmount);

//   const isFullyPaid =
//     newPaidAmount >= totalAmount;

//   // ==========================================
//   // 3. UPDATE BOOKING
//   // ==========================================

//   const updatedBooking =
//     await tx.eventBooking.update({
//       where: {
//         id: booking.id,
//       },

//       data: {
//         paidAmount: newPaidAmount,

//         paymentId: payment.id,

//         status: isFullyPaid
//           ? EventBookingStatus.CONFIRMED
//           : EventBookingStatus.PAYMENT_PENDING,
//       },

//       include: {
//         tickets: true,
//       },
//     });

//   // ==========================================
//   // 4. GENERATE QR FOR EACH TICKET
//   // ==========================================

//   if (isFullyPaid) {
//     for (
//       const ticket of updatedBooking.tickets
//     ) {
//       if (
//         ticket.status ===
//         EventTicketStatus.CONFIRMED
//       ) {
//         continue;
//       }

//       const qrData = JSON.stringify({
//         type: "EVENT_TICKET",

//         bookingId:
//           updatedBooking.id,

//         bookingNumber:
//           updatedBooking.bookingNumber,

//         ticketId:
//           ticket.ticketId,

//         ticketType:
//           ticket.ticketType,

//         eventId:
//           updatedBooking.eventId,
//       });

//       const qrCodeUrl =
//         await QRCode.toDataURL(
//           qrData,
//           {
//             errorCorrectionLevel: "H",
//             margin: 2,
//             width: 400,
//           },
//         );

//       await tx.eventBookingTicket.update({
//         where: {
//           id: ticket.id,
//         },

//         data: {
//           qrCodeUrl,

//           status:
//             EventTicketStatus.CONFIRMED,
//         },
//       });

//       console.log(
//         "QR GENERATED:",
//         ticket.ticketId,
//         ticket.ticketType,
//       );
//     }
//   }

//   console.log(
//     "========== EVENT BOOKING UPDATED ==========",
//   );

//   console.log(
//     "Booking ID:",
//     updatedBooking.id,
//   );

//   console.log(
//     "Payment ID:",
//     updatedBooking.paymentId,
//   );

//   console.log(
//     "Total Tickets:",
//     updatedBooking.ticketCount,
//   );

//   console.log(
//     "Paid Amount:",
//     updatedBooking.paidAmount,
//   );

//   console.log(
//     "Booking Status:",
//     updatedBooking.status,
//   );

//   return updatedBooking;
// }




import {
  EventBookingStatus,
  EventBookingPaymentStatus,
  EventTicketStatus,
  PaymentPurpose,
  PaymentStatus,
  Payment,
  Prisma,
} from "@prisma/client";
import { createHash, randomBytes } from "crypto";

import QRCode from "qrcode";
import { notifyBookingConfirmed } from "../../event-partner/organizer-management/notifications/notification.service";

export const confirmsEventBooking = async (
  tx: Prisma.TransactionClient,
  payment: Payment,
) => {
  // ==========================================
  // 1. VALIDATE PAYMENT
  // ==========================================

  if (!payment.referenceId) {
    throw new Error("Event booking reference missing");
  }

  if (payment.purpose !== PaymentPurpose.EVENT_BOOKING) {
    throw new Error("Invalid payment purpose");
  }

  if (payment.status !== PaymentStatus.COMPLETED) {
    throw new Error("Payment is not completed");
  }

  // ==========================================
  // 2. GET BOOKING
  // ==========================================

  const booking = await tx.eventBooking.findFirst({
    where: {
      id: payment.referenceId,
      userId: payment.userId,
    },
    include: {
      tickets: true,
    },
  });

  if (!booking) {
    throw new Error("Event booking not found");
  }

  if (booking.paymentId && booking.paymentId !== payment.id) {
    throw new Error("Booking payment mismatch");
  }

  // ==========================================
  // 3. PREVENT DUPLICATE CONFIRMATION
  // ==========================================

  if (
    booking.status === EventBookingStatus.CONFIRMED ||
    booking.status === EventBookingStatus.ATTENDED
  ) {
    if (booking.paymentId !== payment.id) {
      throw new Error("Booking already paid");
    }

    return booking;
  }

  if (
    booking.status !== EventBookingStatus.PENDING &&
    booking.status !== EventBookingStatus.EXPIRED &&
    booking.status !== EventBookingStatus.PAYMENT_PENDING
  ) {
    throw new Error("Booking cannot be confirmed");
  }

  // ==========================================
  // 4. VALIDATE PAYMENT AMOUNT
  // ==========================================

  const paymentAmount = new Prisma.Decimal(
    payment.amount,
  );

  if (
    paymentAmount.lte(0) ||
    !paymentAmount.equals(booking.totalAmount)
  ) {
    throw new Error("Payment amount mismatch");
  }

  if (payment.currency !== "INR") {
    throw new Error("Invalid payment currency");
  }

  // A late gateway capture must not reclaim seats already released to other users.
  if (booking.status === EventBookingStatus.EXPIRED) {
    if (booking.paymentId === payment.id && booking.paymentStatus === "PAID") return booking;
    return tx.eventBooking.update({
      where: { id: booking.id, status: "EXPIRED", updatedAt: booking.updatedAt },
      data: {
        paymentId: payment.id,
        paymentStatus: "PAID",
        paidAmount: paymentAmount,
        refundEligible: true,
        refundAmount: paymentAmount,
        refundStatus: "REQUESTED",
        refundRequestedAt: new Date(),
        refundReason: "Payment received after booking expiry",
        histories: {
          create: {
            action: "LATE_PAYMENT_REVIEW_REQUIRED",
            actorType: "PAYMENT_GATEWAY",
            metadata: { paymentId: payment.id },
          },
        },
      },
      include: { tickets: true },
    });
  }

  // ==========================================
  // 5. VALIDATE TICKET RECORDS
  // ==========================================

  if (
    booking.tickets.length === 0 ||
    booking.tickets.length !== booking.ticketCount
  ) {
    throw new Error("Invalid booking ticket count");
  }

  let calculatedTotal = new Prisma.Decimal(0);

  for (const ticket of booking.tickets) {
    if (ticket.status !== EventTicketStatus.PENDING) {
      throw new Error("Invalid ticket status");
    }

    if (
      ticket.basePrice === null ||
      ticket.totalAmount === null
    ) {
      throw new Error(
        "Ticket pricing snapshot is missing",
      );
    }

    calculatedTotal = calculatedTotal.plus(
      ticket.totalAmount,
    );
  }

  if (!calculatedTotal.equals(booking.totalAmount)) {
    throw new Error("Ticket pricing total mismatch");
  }

  const confirmedAt = new Date();

  // ==========================================
  // 6. CONFIRM BOOKING
  // ==========================================

  await tx.eventBooking.update({
    where: {
      id: booking.id,
      status: { in: ["PENDING", "PAYMENT_PENDING"] },
      expiredAt: null,
    },
    data: {
      paymentId: payment.id,

      paidAmount: paymentAmount,

      status: EventBookingStatus.CONFIRMED,

      paymentStatus: EventBookingPaymentStatus.PAID,

      confirmedAt,
    },
  });

  // ==========================================
  // 7. GENERATE SECURE QR FOR EVERY TICKET
  // ==========================================

  for (const ticket of booking.tickets) {
    // Generate secure 256-bit random token
    const qrToken = randomBytes(32).toString("hex");

    // Generate SHA-256 hash
    const qrTokenHash = createHash("sha256")
      .update(qrToken, "utf8")
      .digest("hex");

    // QR payload for organizer scanner
    const qrPayload = `WELVORS_TICKET:${qrToken}`;

    // Generate QR image
    const qrCodeUrl = await QRCode.toDataURL(
      qrPayload,
      {
        errorCorrectionLevel: "H",
        margin: 2,
        width: 400,
      },
    );

    // ========================================
    // 8. SAVE CONFIRMED TICKET
    // ========================================

    await tx.eventBookingTicket.update({
      where: {
        id: ticket.id,
      },
      data: {
        qrCodeUrl,

        qrTokenHash,

        status: EventTicketStatus.CONFIRMED,

        issuedAt: confirmedAt,
      },
    });
  }

  // ==========================================
  // 9. RETURN UPDATED BOOKING
  // ==========================================

  await notifyBookingConfirmed(tx, booking);

  return tx.eventBooking.findUniqueOrThrow({
    where: {
      id: booking.id,
    },
    include: {
      tickets: true,
    },
  });
};
