import { Prisma } from "@prisma/client";
import { prisma } from "../../prisma/prismaClient";

// ============================================
// COMMON BOOKING INCLUDE
// ============================================

export const eventBookingInclude = {
  event: {
    select: {
      id: true,
      title: true,
      tagline: true,
      eventDurationType: true,
      tripType: true,
      priceType: true,
      status: true,

      cancellationPolicy: true,
      cancellationDescription: true,
      refundPolicy: true,
      reschedulingPolicy: true,

      photos: {
        where: {
          photoType: "EVENT",
        },

        orderBy: {
          sortOrder: "asc",
        },

        select: {
          id: true,
          photoUrl: true,
          sortOrder: true,
        },
      },

      venue: {
        select: {
          venueName: true,
          fullAddress: true,
          venueType: true,
          exactMeetingPoint: true,
          googleMapsLink: true,
          latitude: true,
          longitude: true,
        },
      },

      tripDetails: {
        select: {
          totalDays: true,
          travelBy: true,

          pickupCity: true,
          pickupPoint: true,
          exactPickupSpot: true,
          pickupMapsLink: true,
          pickupLatitude: true,
          pickupLongitude: true,

          destinationPlace: true,
          destinationArea: true,

          dropCity: true,
          dropPoint: true,
        },
      },
    },
  },

  // Actual booked event date
  eventDate: {
    select: {
      id: true,
      eventId: true,
      startDateTime: true,
      endDateTime: true,
      gateOpensAt: true,
      timezone: true,
      status: true,
      reactivationId: true,
      isPrimary: true,
      isMoreDate: true,
    },
  },

  payment: {
    select: {
      id: true,
      userId: true,
      referenceId: true,
      purpose: true,
      payment_id: true,
      transactionId: true,
      amount: true,
      currency: true,
      status: true,
      paidAt: true,
      gatewayResponse: true,
    },
  },

  tickets: {
  orderBy: [
    { createdAt: "asc" },
    { id: "asc" },
  ],

  select: {
    id: true,
    bookingId: true,
    ticketId: true,
    ticketType: true,

    // Pricing
    ticketAmount: true,
    basePrice: true,
    discountAmount: true,
    platformFee: true,
    gstAmount: true,
    totalAmount: true,

    // Guest count
    guestCount: true,

    // Ticket status
    qrCodeUrl: true,
    status: true,

    // Lifecycle
    issuedAt: true,
    cancelledAt: true,
    checkedInAt: true,
    checkedOutAt: true,

    // Cancellation
    cancellationReason: true,
    cancelledById: true,
    cancelledByType: true,

    // Refund
    refundedAmount: true,

    // Guests
    guests: {
      select: {
        id: true,
        bookingTicketId: true,
        userId: true,
        fullName: true,
        email: true,
        phoneNumber: true,
        age: true,
        gender: true,
        isPrimaryGuest: true,
        checkedInAt: true,
        checkedOutAt: true,
        isNoShow: true,
        createdAt: true,
        updatedAt: true,
      },
    },

    // Timestamps
    createdAt: true,
    updatedAt: true,
  },
},
} satisfies Prisma.EventBookingInclude;

// ============================================
// BOOKING RESULT TYPE
// ============================================

export type EventBookingDetails =
  Prisma.EventBookingGetPayload<{
    include: typeof eventBookingInclude;
  }>;

// ============================================
// 1. FIND USER BOOKING
// ============================================

export const findUserEventBookingRepository = async (
  bookingId: string,
  userId: string,
) => {
  return prisma.eventBooking.findFirst({
    where: {
      id: bookingId,
      userId,
    },

    include: eventBookingInclude,
  });
};

// ============================================
// 2. GET ALL USER BOOKINGS
// ============================================

export const getUserEventBookingsRepository = async (
  where: Prisma.EventBookingWhereInput,
  page: number,
  limit: number,
) => {
  const skip = (page - 1) * limit;

  const [bookings, total] = await prisma.$transaction(
    [
      prisma.eventBooking.findMany({
        where,

        skip,
        take: limit,

        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],

        include: eventBookingInclude,
      }),

      prisma.eventBooking.count({
        where,
      }),
    ],
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );

  return {
    bookings,
    total,
  };
};

// ============================================
// 3. FIND BOOKING FOR CANCELLATION
// ============================================

export const findEventBookingForCancellation = async (
  tx: Prisma.TransactionClient,
  bookingId: string,
  userId: string,
) => {
  return tx.eventBooking.findFirst({
    where: {
      id: bookingId,
      userId,
    },

    include: eventBookingInclude,
  });
};

// ============================================
// 4. UPDATE CANCELLED BOOKING
// ============================================

export const cancelEventBookingRepository = async (
  tx: Prisma.TransactionClient,
  bookingId: string,
  userId: string,
  data: Prisma.EventBookingUpdateManyMutationInput,
  cancellationReason: string,
  cancelledAt: Date,
) => {
  const updated = await tx.eventBooking.updateMany({
    where: {
      id: bookingId,
      userId,
      status: "CONFIRMED",
      paymentStatus: "PAID",
      refundStatus: "NOT_REQUESTED",
    },

    data,
  });

  if (updated.count !== 1) {
    throw new Error(
      "Booking status changed. Please try again",
    );
  }

  // Cancel all confirmed tickets
  await tx.eventBookingTicket.updateMany({
    where: {
      bookingId,
      status: "CONFIRMED",
      checkedInAt: null,
    },

    data: {
      status: "CANCELLED",

      cancelledAt,

      cancellationReason,

      cancelledById: userId,

      cancelledByType: "USER",

      // Disable cancelled ticket QR
      qrCodeUrl: null,
      qrTokenHash: null,
    },
  });

  return tx.eventBooking.findUniqueOrThrow({
    where: {
      id: bookingId,
    },

    include: eventBookingInclude,
  });
};