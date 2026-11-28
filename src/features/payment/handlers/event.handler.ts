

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

import QRCode from "qrcode";

export async function confirmsEventBooking(
  tx: Prisma.TransactionClient,
  payment: Payment,
) {
  console.log(
    "========== CONFIRM EVENT BOOKING ==========",
  );

  if (!payment.referenceId) {
    throw new Error(
      "Event booking referenceId missing from payment",
    );
  }

  if (payment.purpose !== PaymentPurpose.EVENT_BOOKING) {
    throw new Error("Invalid payment purpose");
  }

  if (payment.status !== PaymentStatus.COMPLETED) {
    throw new Error("Payment is not completed");
  }

  // ==========================================
  // 1. GET EXACT BOOKING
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

  // ==========================================
  // 2. VALIDATE PAYMENT LINK
  // ==========================================

  if (
    booking.paymentId &&
    booking.paymentId !== payment.id
  ) {
    throw new Error(
      "Payment does not belong to this booking",
    );
  }

  // ==========================================
  // 3. IDEMPOTENCY
  // ==========================================

  if (
    booking.status === EventBookingStatus.CONFIRMED ||
    booking.status === EventBookingStatus.ATTENDED
  ) {
    if (booking.paymentId !== payment.id) {
      throw new Error("Booking payment ID mismatch");
    }

    console.log(
      "Event booking already confirmed:",
      booking.id,
    );

    return booking;
  }

  if (
    booking.status !== EventBookingStatus.PENDING &&
    booking.status !== EventBookingStatus.PAYMENT_PENDING
  ) {
    throw new Error(
      `Booking cannot be confirmed from status ${booking.status}`,
    );
  }

  // ==========================================
  // 4. PAYMENT CALCULATION
  // ==========================================

  const paymentAmount = new Prisma.Decimal(
    payment.amount,
  );

  const totalAmount = new Prisma.Decimal(
    booking.totalAmount,
  );

  if (payment.currency !== "INR") {
    throw new Error("Invalid payment currency");
  }

  if (
    paymentAmount.lte(0) ||
    !paymentAmount.equals(totalAmount)
  ) {
    throw new Error("Event booking payment amount mismatch");
  }

  const confirmedAt = new Date();

  // ==========================================
  // 5. VALIDATE TICKETS
  // ==========================================

  if (
    booking.tickets.length !== booking.ticketCount
  ) {
    throw new Error("Booking ticket count mismatch");
  }

  if (
    booking.tickets.some(
      (ticket) =>
        ticket.status !== EventTicketStatus.PENDING,
    )
  ) {
    throw new Error("Booking contains invalid ticket status");
  }

  // ==========================================
  // 6. UPDATE BOOKING
  // ==========================================

  const updatedBooking = await tx.eventBooking.update({
    where: {
      id: booking.id,
    },

    data: {
      paidAmount: paymentAmount,

      paymentId: payment.id,

      status: EventBookingStatus.CONFIRMED,

      // NEW FIELD
      paymentStatus: EventBookingPaymentStatus.PAID,

      // NEW FIELD
      confirmedAt,
    },

    include: {
      tickets: true,
    },
  });

  // ==========================================
  // 7. CONFIRM TICKETS + GENERATE QR
  // ==========================================

  for (const ticket of updatedBooking.tickets) {
    // Existing QR format retained

    const qrData = JSON.stringify({
      type: "EVENT_TICKET",

      bookingId: updatedBooking.id,

      bookingNumber: updatedBooking.bookingNumber,

      ticketId: ticket.ticketId,

      ticketType: ticket.ticketType,

      eventId: updatedBooking.eventId,
    });

    const qrCodeUrl = await QRCode.toDataURL(
      qrData,
      {
        errorCorrectionLevel: "H",
        margin: 2,
        width: 400,
      },
    );

    await tx.eventBookingTicket.update({
      where: {
        id: ticket.id,
      },

      data: {
        qrCodeUrl,

        status: EventTicketStatus.CONFIRMED,

        // NEW FIELD
        issuedAt: confirmedAt,
      },
    });

    console.log(
      "QR generated for ticket:",
      ticket.ticketId,
    );
  }

  // ==========================================
  // 8. GET FINAL UPDATED BOOKING
  // ==========================================

  const finalBooking =
    await tx.eventBooking.findUniqueOrThrow({
      where: {
        id: updatedBooking.id,
      },

      include: {
        tickets: true,
      },
    });

  console.log(
    "========== EVENT BOOKING CONFIRMED ==========",
  );

  console.log("Booking ID:", finalBooking.id);

  console.log("Payment ID:", finalBooking.paymentId);

  console.log("Booking status:", finalBooking.status);

  console.log("Payment status:", finalBooking.paymentStatus);

  console.log("Paid amount:", finalBooking.paidAmount);

  console.log("Confirmed at:", finalBooking.confirmedAt);

  return finalBooking;
}