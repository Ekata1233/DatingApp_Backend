import {
  Prisma,
  EventBookingStatus,
  EventTicketStatus,
  EventDurationType,
} from "@prisma/client";


import type {
  GetAdminUserEventsInput,
} from "./users.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// HELPER - GET BOOKING DISPLAY STATUS
// ==========================================

const getBookingDisplayStatus = (
  status: EventBookingStatus,
  seatCount: number,
): string => {
  switch (status) {
    case EventBookingStatus.CONFIRMED:
      return `Booked · ${seatCount} ${
        seatCount === 1 ? "seat" : "seats"
      }`;

    case EventBookingStatus.ATTENDED:
      return "Attended";

    case EventBookingStatus.COMPLETED:
      return "Completed";

    case EventBookingStatus.PENDING:
      return "Pending";

    case EventBookingStatus.PAYMENT_PENDING:
      return "Payment pending";

    case EventBookingStatus.PARTIALLY_CANCELLED:
      return "Partially cancelled";

    case EventBookingStatus.CANCELLED:
      return "Cancelled";

    case EventBookingStatus.EXPIRED:
      return "Expired";

    case EventBookingStatus.REFUND_PENDING:
      return "Refund pending";

    case EventBookingStatus.REFUNDED:
      return "Refunded";

    default:
      return status;
  }
};

// ==========================================
// HELPER - GET STATUS COLOR
// ==========================================

const getBookingStatusColor = (
  status: EventBookingStatus,
): string => {
  switch (status) {
    case EventBookingStatus.CONFIRMED:
      return "GREEN";

    case EventBookingStatus.ATTENDED:
    case EventBookingStatus.COMPLETED:
    case EventBookingStatus.EXPIRED:
      return "GRAY";

    case EventBookingStatus.PENDING:
    case EventBookingStatus.PAYMENT_PENDING:
    case EventBookingStatus.REFUND_PENDING:
    case EventBookingStatus.PARTIALLY_CANCELLED:
      return "AMBER";

    case EventBookingStatus.CANCELLED:
      return "RED";

    case EventBookingStatus.REFUNDED:
      return "BLUE";

    default:
      return "GRAY";
  }
};

// ==========================================
// GET ADMIN USER EVENTS SERVICE
// ==========================================

export const getAdminUserEventsService = async (
  input: GetAdminUserEventsInput,
) => {
  const {
    userId,
    page,
    limit,
    status,
    eventDurationType,
  } = input;

  const skip = (page - 1) * limit;

  // ========================================
  // STEP 1 - CHECK USER EXISTS
  // ========================================

  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      id: true,
    },
  });

  if (!user) {
    throw new Error("User not found");
  }

  // ========================================
  // STEP 2 - BASE WHERE
  // ========================================

  const baseWhere: Prisma.EventBookingWhereInput = {
    userId,
  };

  // ========================================
  // STEP 3 - APPLY FILTERS
  // ========================================

  const where: Prisma.EventBookingWhereInput = {
    ...baseWhere,
  };

  if (status) {
    where.status = status;
  }

  if (eventDurationType) {
    where.event = {
      is: {
        eventDurationType,
      },
    };
  }

  // ========================================
  // STEP 4 - FETCH EVENTS AND SUMMARY
  // ========================================

  const [
    bookings,
    totalItems,
    totalEvents,
    totalBooked,
    totalAttended,
    totalCompleted,
    totalCancelled,
    totalRefunded,
    totalPending,
    amountSummary,
  ] = await prisma.$transaction([
    // ======================================
    // EVENT BOOKINGS
    // ======================================

    prisma.eventBooking.findMany({
      where,

      skip,
      take: limit,

      orderBy: [
        {
          createdAt: "desc",
        },
        {
          id: "desc",
        },
      ],

      select: {
        id: true,
        bookingNumber: true,
        eventId: true,
        eventDateId: true,

        ticketCount: true,
        ticketAmount: true,
        platformFee: true,
        gstAmount: true,
        discountAmount: true,
        totalAmount: true,
        paidAmount: true,

        status: true,
        paymentStatus: true,

        refundAmount: true,
        refundStatus: true,

        bookingSource: true,

        confirmedAt: true,
        cancelledAt: true,
        completedAt: true,
        createdAt: true,

        // ==================================
        // EVENT DETAILS
        // ==================================

        event: {
          select: {
            id: true,
            title: true,
            eventDurationType: true,
            tripType: true,
            status: true,
            isDeleted: true,

            // Single-day venue

            venue: {
              select: {
                venueName: true,
                fullAddress: true,
                latitude: true,
                longitude: true,
              },
            },

            // Multi-day trip details

            tripDetails: {
              select: {
                totalDays: true,
                pickupCity: true,
                pickupPoint: true,
                destinationPlace: true,
                destinationArea: true,
                dropCity: true,
              },
            },
          },
        },

        // ==================================
        // BOOKED EVENT DATE
        // ==================================

        eventDate: {
          select: {
            id: true,
            startDateTime: true,
            endDateTime: true,
            timezone: true,
            status: true,
          },
        },

        // ==================================
        // BOOKING TICKETS
        // ==================================

        tickets: {
          select: {
            id: true,
            ticketId: true,
            ticketType: true,
            guestCount: true,
            status: true,
            checkedInAt: true,
            checkedOutAt: true,

            // ==============================
            // GUEST ATTENDANCE
            // ==============================

            guests: {
              select: {
                id: true,
                fullName: true,
                gender: true,
                age: true,
                userId: true,
                isPrimaryGuest: true,
                checkedInAt: true,
                checkedOutAt: true,
                isNoShow: true,
              },
            },
          },
        },
      },
    }),

    // ======================================
    // FILTERED TOTAL ITEMS
    // ======================================

    prisma.eventBooking.count({
      where,
    }),

    // ======================================
    // TOTAL EVENTS
    // ======================================

    prisma.eventBooking.count({
      where: baseWhere,
    }),

    // ======================================
    // TOTAL BOOKED
    // ======================================

    prisma.eventBooking.count({
      where: {
        ...baseWhere,
        status: EventBookingStatus.CONFIRMED,
      },
    }),

    // ======================================
    // TOTAL ATTENDED
    // ======================================

    prisma.eventBooking.count({
      where: {
        ...baseWhere,
        status: EventBookingStatus.ATTENDED,
      },
    }),

    // ======================================
    // TOTAL COMPLETED
    // ======================================

    prisma.eventBooking.count({
      where: {
        ...baseWhere,
        status: EventBookingStatus.COMPLETED,
      },
    }),

    // ======================================
    // TOTAL CANCELLED
    // ======================================

    prisma.eventBooking.count({
      where: {
        ...baseWhere,
        status: EventBookingStatus.CANCELLED,
      },
    }),

    // ======================================
    // TOTAL REFUNDED
    // ======================================

    prisma.eventBooking.count({
      where: {
        ...baseWhere,
        status: EventBookingStatus.REFUNDED,
      },
    }),

    // ======================================
    // TOTAL PENDING
    // ======================================

    prisma.eventBooking.count({
      where: {
        ...baseWhere,
        status: {
          in: [
            EventBookingStatus.PENDING,
            EventBookingStatus.PAYMENT_PENDING,
          ],
        },
      },
    }),

    // ======================================
    // TOTAL PAID AND REFUND AMOUNT
    // ======================================

    prisma.eventBooking.aggregate({
      where: baseWhere,

      _sum: {
        paidAmount: true,
        refundAmount: true,
      },
    }),
  ]);

  // ========================================
  // STEP 5 - FORMAT EVENTS RESPONSE
  // ========================================

  const events = bookings.map((booking) => {
    const event = booking.event;

    const eventDate = booking.eventDate;

    // ======================================
    // EVENT LOCATION
    // ======================================

    let city: string | null = null;

    let venueName: string | null = null;

    let fullAddress: string | null = null;

    let destinationPlace: string | null = null;

    if (
      event.eventDurationType ===
      EventDurationType.MULTI_DAY
    ) {
      city =
        event.tripDetails?.pickupCity ?? null;

      venueName =
        event.tripDetails?.pickupPoint ?? null;

      destinationPlace =
        event.tripDetails?.destinationPlace ??
        null;
    } else {
      venueName =
        event.venue?.venueName ?? null;

      fullAddress =
        event.venue?.fullAddress ?? null;
    }

    // ======================================
    // VALID TICKETS
    // ======================================

    const validTickets = booking.tickets.filter(
      (ticket) =>
        ticket.status !==
          EventTicketStatus.CANCELLED &&
        ticket.status !==
          EventTicketStatus.EXPIRED &&
        ticket.status !==
          EventTicketStatus.PENDING,
    );

    // ======================================
    // SEAT COUNT
    // ======================================

    const seatCount = validTickets.reduce(
      (total, ticket) =>
        total + ticket.guestCount,
      0,
    );

    // ======================================
    // GUEST ATTENDANCE
    // ======================================

    const guests = validTickets.flatMap(
      (ticket) => ticket.guests,
    );

    const checkedInGuests = guests.filter(
      (guest) => guest.checkedInAt !== null,
    ).length;

    const checkedOutGuests = guests.filter(
      (guest) => guest.checkedOutAt !== null,
    ).length;

    const noShowGuests = guests.filter(
      (guest) => guest.isNoShow,
    ).length;

    // Selected user's own attendance

    const userGuests = guests.filter(
      (guest) => guest.userId === userId,
    );

    const hasUserCheckedIn = userGuests.some(
      (guest) => guest.checkedInAt !== null,
    );

    const hasUserCheckedOut = userGuests.some(
      (guest) => guest.checkedOutAt !== null,
    );

    const isUserNoShow = userGuests.some(
      (guest) => guest.isNoShow,
    );

    // ======================================
    // RETURN EVENT ITEM
    // ======================================

    return {
      bookingId: booking.id,

      bookingNumber: booking.bookingNumber,

      eventId: booking.eventId,

      eventDateId: booking.eventDateId,

      title: event.title,

      eventDurationType:
        event.eventDurationType,

      tripType: event.tripType,

      // Event date

      startDateTime: eventDate.startDateTime,

      endDateTime: eventDate.endDateTime,

      timezone: eventDate.timezone,

      // Location

      city,

      venueName,

      fullAddress,

      destinationPlace,

      locationLabel:
        city ?? fullAddress ?? venueName,

      // Tickets

      ticketCount: booking.ticketCount,
      ticketGuests: booking.tickets.map(({ ticketId, ticketType, guests }) => ({
        ticketId, ticketType, guests,
      })),

      activeTicketCount: validTickets.length,

      seatCount,

      // Pricing

      ticketAmount: Number(
        booking.ticketAmount,
      ),

      platformFee: Number(
        booking.platformFee,
      ),

      gstAmount: Number(
        booking.gstAmount,
      ),

      discountAmount: Number(
        booking.discountAmount,
      ),

      totalAmount: Number(
        booking.totalAmount,
      ),

      paidAmount: Number(
        booking.paidAmount,
      ),

      refundAmount: Number(
        booking.refundAmount ?? 0,
      ),

      currency: "INR",

      // Status

      bookingStatus: booking.status,

      paymentStatus: booking.paymentStatus,

      refundStatus: booking.refundStatus,

      eventStatus: event.status,

      eventDateStatus: eventDate.status,

      displayStatus: getBookingDisplayStatus(
        booking.status,
        seatCount,
      ),

      statusColor: getBookingStatusColor(
        booking.status,
      ),

      // Attendance

      attendance: {
        checkedInGuests,

        checkedOutGuests,

        noShowGuests,

        hasUserCheckedIn,

        hasUserCheckedOut,

        isUserNoShow,
      },

      // Additional details

      bookingSource: booking.bookingSource,

      isEventDeleted: event.isDeleted,

      bookedAt: booking.createdAt,

      confirmedAt: booking.confirmedAt,

      cancelledAt: booking.cancelledAt,

      completedAt: booking.completedAt,
    };
  });

  // ========================================
  // STEP 6 - PAGINATION
  // ========================================

  const totalPages = Math.ceil(
    totalItems / limit,
  );

  // ========================================
  // STEP 7 - FINAL RESPONSE
  // ========================================

  return {
    summary: {
      totalEvents,

      totalBooked,

      totalAttended,

      totalCompleted,

      totalCancelled,

      totalRefunded,

      totalPending,

      totalPaidAmount: Number(
        amountSummary._sum.paidAmount ?? 0,
      ),

      totalRefundAmount: Number(
        amountSummary._sum.refundAmount ?? 0,
      ),

      currency: "INR",
    },

    events,

    pagination: {
      page,

      limit,

      totalItems,

      totalPages,

      hasNextPage: page < totalPages,

      hasPreviousPage: page > 1,
    },
  };
};
