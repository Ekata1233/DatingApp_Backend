import {
  EventBookingStatus,
  EventBookingPaymentStatus,
  EventBookingRefundStatus,
  EventTicketStatus,
  EventDateStatus,
  PaymentPurpose,
  PaymentStatus,
  Prisma,
} from "@prisma/client";

import { prisma } from "../../prisma/prismaClient";

import {
  EventBookingDetails,
  findUserEventBookingRepository,
  getUserEventBookingsRepository,
  findEventBookingForCancellation,
  cancelEventBookingRepository,
} from "./event.repository";

import {
  CancelEventBookingInput,
  GetUserEventBookingsQuery,
} from "./event.validation";

// ============================================
// ERROR HANDLER
// ============================================

export class EventBookingError extends Error {
  constructor(
    message: string,
    public statusCode: number = 400,
  ) {
    super(message);
    this.name = "EventBookingError";
  }
}

// ============================================
// TYPES
// ============================================

type GetUserEventBookingsParams =
  GetUserEventBookingsQuery & {
    userId: string;
  };

// ============================================
// HELPER: JSON OBJECT
// ============================================

const getJsonObject = (
  value: Prisma.JsonValue | null,
): Record<string, unknown> => {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return {};
  }

  return value as Record<string, unknown>;
};

// ============================================
// HELPER: PAYMENT METHOD
// ============================================

const getPaymentMethod = (
  gatewayResponse: Prisma.JsonValue | null,
) => {
  const gateway = getJsonObject(gatewayResponse);

  const method = gateway.razorpayMethod;

  if (typeof method !== "string") {
    return null;
  }

  const paymentMethods: Record<string, string> = {
    upi: "UPI",
    card: "Card",
    netbanking: "Net Banking",
    wallet: "Wallet",
    emi: "EMI",
    paylater: "Pay Later",
  };

  return paymentMethods[method] ?? method;
};

// ============================================
// HELPER: CHECK VERIFIED PAYMENT RECORD
// ============================================

export const hasCompletedPayment = (
  booking: Pick<EventBookingDetails, "id" | "userId" | "totalAmount" | "paidAmount" | "paymentStatus"> & {
    payment: Pick<NonNullable<EventBookingDetails["payment"]>, "status" | "purpose" | "userId" | "referenceId" | "currency" | "amount"> | null;
  },
) => {
  const payment = booking.payment;

  return (
    payment !== null &&
    payment.status === PaymentStatus.COMPLETED &&
    payment.purpose === PaymentPurpose.EVENT_BOOKING &&
    payment.userId === booking.userId &&
    payment.referenceId === booking.id &&
    payment.currency === "INR" &&
    payment.amount.equals(booking.totalAmount) &&
    booking.paidAmount.equals(booking.totalAmount) &&
    booking.paymentStatus ===
      EventBookingPaymentStatus.PAID
  );
};

// ============================================
// HELPER: BOOKING DISPLAY STATUS
// ============================================

const getBookingDisplayStatus = (
  booking: EventBookingDetails,
) => {
  const now = new Date();

  if (
    booking.status === EventBookingStatus.REFUND_PENDING
  ) {
    return "REFUND_PENDING";
  }

  if (
    booking.status === EventBookingStatus.REFUNDED
  ) {
    return "REFUNDED";
  }

  if (
    booking.status === EventBookingStatus.CANCELLED
  ) {
    return "CANCELLED";
  }

  if (
    booking.status ===
    EventBookingStatus.PARTIALLY_CANCELLED
  ) {
    return "PARTIALLY_CANCELLED";
  }

  if (
    booking.status === EventBookingStatus.EXPIRED
  ) {
    return "EXPIRED";
  }

  if (
    booking.status === EventBookingStatus.COMPLETED ||
    booking.status === EventBookingStatus.ATTENDED
  ) {
    return "COMPLETED";
  }

  if (
    booking.status === EventBookingStatus.PENDING ||
    booking.status === EventBookingStatus.PAYMENT_PENDING
  ) {
    return "PAYMENT_PENDING";
  }

  if (!hasCompletedPayment(booking)) {
    return "PAYMENT_VERIFICATION_REQUIRED";
  }

  if (
    booking.eventDate.status === EventDateStatus.CANCELLED
  ) {
    return "EVENT_CANCELLED";
  }

  if (
    booking.eventDate.status === EventDateStatus.COMPLETED ||
    booking.eventDate.status === EventDateStatus.EXPIRED
  ) {
    return "PAST";
  }

  if (
    booking.eventDate.endDateTime &&
    booking.eventDate.endDateTime <= now
  ) {
    return "PAST";
  }

  if (
    booking.eventDate.startDateTime <= now
  ) {
    return booking.eventDate.endDateTime
      ? "ONGOING"
      : "STARTED";
  }

  return "UPCOMING";
};

// ============================================
// HELPER: FORMAT BOOKING RESPONSE
// ============================================

const formatEventBooking = (
  booking: EventBookingDetails,
) => {
  const event = booking.event;
  const eventDate = booking.eventDate;

  const isMultiDay =
    event.eventDurationType === "MULTI_DAY";

  const now = new Date();

  const paymentCompleted =
    hasCompletedPayment(booking);

  const canShowQr =
    paymentCompleted &&
    (
      booking.status === EventBookingStatus.CONFIRMED ||
      booking.status ===
        EventBookingStatus.PARTIALLY_CANCELLED
    ) &&
    eventDate.status === EventDateStatus.SCHEDULED &&
    (
      !eventDate.endDateTime ||
      eventDate.endDateTime > now
    );

  const canCancel =
    paymentCompleted &&
    booking.status === EventBookingStatus.CONFIRMED &&
    booking.refundStatus ===
      EventBookingRefundStatus.NOT_REQUESTED &&
    eventDate.status === EventDateStatus.SCHEDULED &&
    eventDate.startDateTime > now &&
    booking.tickets.length === booking.ticketCount &&
    booking.tickets.length > 0 &&
    booking.tickets.every(
      (ticket) =>
        ticket.status === EventTicketStatus.CONFIRMED &&
        !ticket.checkedInAt,
    );

  // COUPLE ticket covers two guests
  const guestCount = booking.tickets.reduce(
    (total, ticket) =>
      total +
      (
        ticket.ticketType === "COUPLE"
          ? 2
          : ticket.guestCount
      ),
    0,
  );

  return {
    id: booking.id,

    bookingId: booking.id,

    bookingNumber: booking.bookingNumber,

    eventId: booking.eventId,

    eventDateId: booking.eventDateId,

    reactivationId: eventDate.reactivationId,

    bookingSource: booking.bookingSource,

    // ========================================
    // STATUS
    // ========================================

    status: booking.status,

    paymentStatus: booking.paymentStatus,

    refundStatus: booking.refundStatus,

    displayStatus: getBookingDisplayStatus(booking),

    canCancel,

    // ========================================
    // PRICING
    // ========================================

    ticketCount: booking.ticketCount,

    guestCount,

    ticketAmount: Number(booking.ticketAmount),

    discountAmount: Number(booking.discountAmount),

    platformFee: Number(booking.platformFee),

    gstAmount: Number(booking.gstAmount),

    couponCode: booking.couponCode,

    totalAmount: Number(booking.totalAmount),

    paidAmount: Number(booking.paidAmount),

    currency: booking.payment?.currency ?? "INR",

    // ========================================
    // BOOKING TIMESTAMPS
    // ========================================

    createdAt: booking.createdAt,

    confirmedAt: booking.confirmedAt,

    completedAt: booking.completedAt,

    expiresAt: booking.expiresAt,

    cancelledAt: booking.cancelledAt,

    expiredAt: booking.expiredAt,

    // ========================================
    // EVENT DETAILS
    // ========================================

    event: {
      id: event.id,

      title: event.title,

      tagline: event.tagline,

      eventDurationType: event.eventDurationType,

      tripType: event.tripType,

      priceType: event.priceType,

      status: event.status,

      heroImage: event.photos[0]?.photoUrl ?? null,

      photos: event.photos,

      // Compatibility with old frontend
      eventDate: eventDate.startDateTime,

      startTime: eventDate.startDateTime,

      endTime: eventDate.endDateTime,

      startDateTime: eventDate.startDateTime,

      endDateTime: eventDate.endDateTime,

      gateOpensAt: eventDate.gateOpensAt,

      timezone: eventDate.timezone,

      eventDateStatus: eventDate.status,

      // Single-day venue or multi-day pickup
      venueName: isMultiDay
        ? event.tripDetails?.pickupPoint ?? null
        : event.venue?.venueName ?? null,

      fullAddress: isMultiDay
        ? event.tripDetails?.exactPickupSpot ?? null
        : event.venue?.fullAddress ?? null,

      city: isMultiDay
        ? event.tripDetails?.pickupCity ?? null
        : null,

      latitude: isMultiDay
        ? event.tripDetails?.pickupLatitude ?? null
        : event.venue?.latitude ?? null,

      longitude: isMultiDay
        ? event.tripDetails?.pickupLongitude ?? null
        : event.venue?.longitude ?? null,

      googleMapsLink: isMultiDay
        ? event.tripDetails?.pickupMapsLink ?? null
        : event.venue?.googleMapsLink ?? null,

      venue: event.venue,

      tripDetails: event.tripDetails,

      cancellationPolicy: event.cancellationPolicy,

      cancellationDescription:
        event.cancellationDescription,

      refundPolicy: event.refundPolicy,

      reschedulingPolicy: event.reschedulingPolicy,
    },

    // ========================================
    // TICKETS
    // ========================================

  // ========================================
// TICKETS
// ========================================

tickets: booking.tickets.map((ticket) => ({
  id: ticket.id,

  bookingId: ticket.bookingId,

  ticketId: ticket.ticketId,

  ticketType: ticket.ticketType,

  // ======================================
  // PRICING
  // ======================================

  basePrice:
    ticket.basePrice !== null
      ? Number(ticket.basePrice)
      : null,

  discountAmount: Number(ticket.discountAmount),

  ticketAmount: Number(ticket.ticketAmount),

  platformFee: Number(ticket.platformFee),

  gstAmount: Number(ticket.gstAmount),

  totalAmount:
    ticket.totalAmount !== null
      ? Number(ticket.totalAmount)
      : null,

  currency: booking.payment?.currency ?? "INR",

  // ======================================
  // GUEST COUNT
  // ======================================

  guestCount:
    ticket.ticketType === "COUPLE"
      ? 2
      : ticket.guestCount,

  // ======================================
  // TICKET STATUS
  // ======================================

  status: ticket.status,

  qrCodeUrl:
    canShowQr &&
    ticket.status === EventTicketStatus.CONFIRMED
      ? ticket.qrCodeUrl
      : null,

  // ======================================
  // LIFECYCLE
  // ======================================

  issuedAt: ticket.issuedAt,

  checkedInAt: ticket.checkedInAt,

  checkedOutAt: ticket.checkedOutAt,

  cancelledAt: ticket.cancelledAt,

  // ======================================
  // CANCELLATION
  // ======================================

  cancellationReason: ticket.cancellationReason,

  cancelledById: ticket.cancelledById,

  cancelledByType: ticket.cancelledByType,

  // ======================================
  // REFUND
  // ======================================

  refundedAmount: Number(ticket.refundedAmount),

  // ======================================
  // GUEST DETAILS
  // ======================================

  guests: ticket.guests,

  // ======================================
  // TIMESTAMPS
  // ======================================

  createdAt: ticket.createdAt,

  updatedAt: ticket.updatedAt,
})),

    // ========================================
    // REFUND DETAILS
    // ========================================

    refund: {
      eligible: booking.refundEligible,

      status: booking.refundStatus,

      amount: Number(booking.refundAmount ?? 0),

      reason: booking.refundReason,

      referenceId: booking.refundReferenceId,

      requestedAt: booking.refundRequestedAt,

      refundedAt: booking.refundedAt,
    },

    cancellation: {
      reason: booking.cancellationReason,

      comment: booking.cancellationComment,

      cancelledAt: booking.cancelledAt,
    },
  };
};

// ============================================
// 1. GET EVENT BOOKING PAYMENT SUCCESS
// ============================================

export const getEventBookingPaymentSuccess = async (
  userId: string,
  bookingId: string,
) => {
  const booking =
    await findUserEventBookingRepository(
      bookingId,
      userId,
    );

  if (!booking) {
    throw new EventBookingError(
      "Event booking not found",
      404,
    );
  }

  const successfulStatuses: EventBookingStatus[] = [
    EventBookingStatus.CONFIRMED,
    EventBookingStatus.ATTENDED,
    EventBookingStatus.COMPLETED,
  ];

  if (!successfulStatuses.includes(booking.status)) {
    throw new EventBookingError(
      `Booking is not confirmed. Current status: ${booking.status}`,
      409,
    );
  }

  if (!hasCompletedPayment(booking)) {
    throw new EventBookingError(
      "Booking payment has not been verified or requires reconciliation",
      409,
    );
  }

  if (!booking.payment) {
    throw new EventBookingError(
      "Payment details not found",
      404,
    );
  }

  const formattedBooking =
    formatEventBooking(booking);

  const gatewayResponse = getJsonObject(
    booking.payment.gatewayResponse,
  );

  return {
    booking: formattedBooking,

    payment: {
      id: booking.payment.id,

      transactionId: booking.payment.payment_id,

      razorpayPaymentId: booking.payment.payment_id,

      orderId: booking.payment.transactionId,

      razorpayOrderId: booking.payment.transactionId,

      paidVia: getPaymentMethod(
        booking.payment.gatewayResponse,
      ),

      paidAt: booking.payment.paidAt,

      amount: Number(booking.payment.amount),

      currency: booking.payment.currency,

      status: booking.payment.status,

      gatewayPaymentStatus:
        gatewayResponse.gateway_status ?? null,
    },

    event: formattedBooking.event,
  };
};

// ============================================
// 2. GET USER EVENT BOOKINGS / MY TICKETS
// ============================================

export const getUserEventBookingsService = async ({
  userId,
  status,
  page,
  limit,
}: GetUserEventBookingsParams) => {
  const where: Prisma.EventBookingWhereInput = {
    userId,
  };

  if (status !== "ALL") {
    where.status = status;
  }

  const { bookings, total } =
    await getUserEventBookingsRepository(
      where,
      page,
      limit,
    );

  const totalPages = Math.ceil(total / limit);

  return {
    filters: {
      status,
    },

    bookings: bookings.map(formatEventBooking),

    pagination: {
      page,
      limit,
      total,
      totalPages,

      hasNextPage: page < totalPages,

      hasPreviousPage: page > 1,
    },
  };
};

// ============================================
// HELPER: GET REFUND POLICY
// ============================================

const getRefundPolicy = (
  booking: EventBookingDetails,
) => {
  const snapshot = getJsonObject(
    booking.policySnapshot,
  );

  const refundWindowHours =
    snapshot.refundWindowHours;

  const refundPercentage =
    snapshot.refundPercentage;

  // Prefer policy saved when booking was created
  if (
    typeof refundWindowHours === "number" &&
    Number.isFinite(refundWindowHours) &&
    refundWindowHours >= 0 &&
    typeof refundPercentage === "number" &&
    Number.isFinite(refundPercentage) &&
    refundPercentage >= 0 &&
    refundPercentage <= 100
  ) {
    return {
      refundWindowHours,
      refundPercentage,
    };
  }

  // Explicitly enable only if old 72-hour policy
  // is applicable to this booking.
  if (
    process.env.ENABLE_LEGACY_EVENT_REFUND_POLICY ===
      "true" &&
    booking.policySnapshot === null &&
    booking.event.cancellationPolicy === "STANDARD"
  ) {
    return {
      refundWindowHours: 72,
      refundPercentage: 100,
    };
  }

  throw new EventBookingError(
    "Refund policy is not configured for this booking. Please contact support",
    409,
  );
};

// ============================================
// 3. CANCEL EVENT BOOKING
// ============================================

// export const cancelEventBookingService = async (
//   userId: string,
//   bookingId: string,
//   input: CancelEventBookingInput,
// ) => {
//   const reason = input.reason.trim();

//   const comment = input.comment?.trim() || null;

//   // Serializable transaction with retries
//   for (let attempt = 0; attempt < 3; attempt++) {
//     try {
//       return await prisma.$transaction(
//         async (tx) => {
//           // ==================================
//           // 1. FIND EXACT USER BOOKING
//           // ==================================

//           const booking =
//             await findEventBookingForCancellation(
//               tx,
//               bookingId,
//               userId,
//             );

//           if (!booking) {
//             throw new EventBookingError(
//               "Event booking not found",
//               404,
//             );
//           }

//           // ==================================
//           // 2. VALIDATE BOOKING STATUS
//           // ==================================

//           if (
//             booking.status !==
//             EventBookingStatus.CONFIRMED
//           ) {
//             throw new EventBookingError(
//               `Booking cannot be cancelled from status ${booking.status}`,
//               409,
//             );
//           }

//           if (!hasCompletedPayment(booking)) {
//             throw new EventBookingError(
//               "Booking payment is not verified",
//               409,
//             );
//           }

//           if (
//             booking.refundStatus !==
//             EventBookingRefundStatus.NOT_REQUESTED
//           ) {
//             throw new EventBookingError(
//               "Refund has already been requested or processed",
//               409,
//             );
//           }

//           // ==================================
//           // 3. VALIDATE TICKETS
//           // ==================================

//           if (
//             booking.tickets.length === 0 ||
//             booking.tickets.length !== booking.ticketCount
//           ) {
//             throw new EventBookingError(
//               "Invalid booking ticket count",
//               409,
//             );
//           }

//           const invalidTicket =
//             booking.tickets.some(
//               (ticket) =>
//                 ticket.status !==
//                   EventTicketStatus.CONFIRMED ||
//                 ticket.checkedInAt !== null ||
//                 ticket.refundedAmount.gt(0),
//             );

//           if (invalidTicket) {
//             throw new EventBookingError(
//               "Used, cancelled or refunded tickets cannot be cancelled again",
//               409,
//             );
//           }

//           // ==================================
//           // 4. VALIDATE ACTUAL EVENT DATE
//           // ==================================

//           if (
//             booking.eventDate.eventId !==
//             booking.eventId
//           ) {
//             throw new EventBookingError(
//               "Booking event date mismatch",
//               409,
//             );
//           }

//           if (
//             booking.eventDate.status !==
//             EventDateStatus.SCHEDULED
//           ) {
//             throw new EventBookingError(
//               "Event date is not scheduled. Contact support for cancellation",
//               409,
//             );
//           }

//           const now = new Date();

//           const eventStartDateTime =
//             booking.eventDate.startDateTime;

//           if (eventStartDateTime <= now) {
//             throw new EventBookingError(
//               "Booking cannot be cancelled after the event has started",
//               409,
//             );
//           }

//           // ==================================
//           // 5. CALCULATE HOURS BEFORE EVENT
//           // ==================================

//           const hoursBeforeEvent =
//             (
//               eventStartDateTime.getTime() -
//               now.getTime()
//             ) /
//             (1000 * 60 * 60);

//           // ==================================
//           // 6. REFUND POLICY
//           // ==================================

//           const {
//             refundWindowHours,
//             refundPercentage,
//           } = getRefundPolicy(booking);

//           const refundEligible =
//             hoursBeforeEvent >= refundWindowHours &&
//             refundPercentage > 0;

//           // ==================================
//           // 7. CALCULATE REFUND AMOUNT
//           // ==================================

//           const refundAmount = refundEligible
//             ? booking.paidAmount
//                 .mul(refundPercentage)
//                 .div(100)
//                 .toDecimalPlaces(
//                   2,
//                   Prisma.Decimal.ROUND_HALF_UP,
//                 )
//             : new Prisma.Decimal(0);

//           const requiresRefund =
//             refundAmount.gt(0);

//           const refundReason = requiresRefund
//             ? `Cancellation qualifies for a ${refundPercentage}% refund under the ${refundWindowHours}-hour policy.`
//             : "Cancellation does not qualify for a refund under the applicable policy.";

//           // ==================================
//           // 8. SET NEW STATUS
//           // ==================================

//           const bookingStatus = requiresRefund
//             ? EventBookingStatus.REFUND_PENDING
//             : EventBookingStatus.CANCELLED;

//           const refundStatus = requiresRefund
//             ? EventBookingRefundStatus.REQUESTED
//             : EventBookingRefundStatus.NOT_REQUESTED;

//           // ==================================
//           // 9. UPDATE BOOKING + TICKETS
//           // ==================================

//           const updatedBooking =
//             await cancelEventBookingRepository(
//               tx,
//               bookingId,
//               userId,
//               {
//                 status: bookingStatus,

//                 cancellationReason: reason,

//                 cancellationComment: comment,

//                 cancelledAt: now,

//                 refundEligible,

//                 refundAmount,

//                 refundReason,

//                 refundStatus,

//                 refundRequestedAt: requiresRefund
//                   ? now
//                   : null,
//               },
//               reason,
//               now,
//             );

//           // ==================================
//           // 10. SAVE BOOKING HISTORY
//           // ==================================

//           await tx.eventBookingHistory.create({
//             data: {
//               bookingId,

//               action: "BOOKING_CANCELLED",

//               previousStatus: booking.status,

//               newStatus: bookingStatus,

//               actorType: "USER",

//               actorId: userId,

//               reason,

//               description: comment,

//               previousData: {
//                 status: booking.status,

//                 paymentStatus: booking.paymentStatus,

//                 refundStatus: booking.refundStatus,
//               },

//               newData: {
//                 status: bookingStatus,

//                 paymentStatus:
//                   updatedBooking.paymentStatus,

//                 refundStatus,

//                 refundAmount: refundAmount.toString(),

//                 cancelledAt: now.toISOString(),
//               },

//               metadata: {
//                 eventId: booking.eventId,

//                 eventDateId: booking.eventDateId,

//                 refundWindowHours,

//                 refundPercentage,

//                 hoursBeforeEvent,
//               },
//             },
//           });

//           // ==================================
//           // 11. RESPONSE
//           // ==================================

//           return {
//             bookingId: updatedBooking.id,

//             bookingNumber:
//               updatedBooking.bookingNumber,

//             bookingStatus: updatedBooking.status,

//             paymentStatus:
//               updatedBooking.paymentStatus,

//             refundStatus:
//               updatedBooking.refundStatus,

//             cancelledAt:
//               updatedBooking.cancelledAt,

//             cancellation: {
//               reason:
//                 updatedBooking.cancellationReason,

//               comment:
//                 updatedBooking.cancellationComment,
//             },

//             refund: {
//               eligible:
//                 updatedBooking.refundEligible,

//               status:
//                 updatedBooking.refundStatus,

//               displayStatus: requiresRefund
//                 ? "REFUND_PENDING"
//                 : "NOT_ELIGIBLE",

//               amount: Number(refundAmount),

//               policyHours: refundWindowHours,

//               refundPercentage,

//               hoursBeforeEvent: Number(
//                 hoursBeforeEvent.toFixed(2),
//               ),

//               reason:
//                 updatedBooking.refundReason,

//               requestedAt:
//                 updatedBooking.refundRequestedAt,
//             },

//             event: {
//               id: updatedBooking.event.id,

//               title: updatedBooking.event.title,

//               eventDateId:
//                 updatedBooking.eventDateId,

//               startDateTime:
//                 updatedBooking.eventDate.startDateTime,

//               endDateTime:
//                 updatedBooking.eventDate.endDateTime,

//               timezone:
//                 updatedBooking.eventDate.timezone,

//               reactivationId:
//                 updatedBooking.eventDate.reactivationId,
//             },

//             tickets: updatedBooking.tickets.map(
//               (ticket) => ({
//                 id: ticket.id,

//                 ticketId: ticket.ticketId,

//                 ticketType: ticket.ticketType,

//                 status: ticket.status,

//                 cancelledAt: ticket.cancelledAt,
//               }),
//             ),
//           };
//         },
//         {
//           isolationLevel:
//             Prisma.TransactionIsolationLevel.Serializable,

//           maxWait: 5000,

//           timeout: 15000,
//         },
//       );
//     } catch (error) {
//       if (
//         error instanceof
//           Prisma.PrismaClientKnownRequestError &&
//         error.code === "P2034" &&
//         attempt < 2
//       ) {
//         continue;
//       }

//       throw error;
//     }
//   }

//   throw new EventBookingError(
//     "Booking cancellation retry exhausted",
//     409,
//   );
// };
