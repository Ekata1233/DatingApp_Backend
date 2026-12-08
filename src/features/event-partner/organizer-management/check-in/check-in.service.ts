    import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import { CheckInContext, CheckInDb, CheckOutInput, ConfirmCheckInInput, GetCheckInGuestsInput } from "./check-in.types";

type VerifyCheckInInput = {
  businessId: string;
  hostId?: string;
  eventId?: string;
  eventDateId?: string;
} & (
  | {
      method: "QR";
      qrToken: string;
    }
  | {
      method: "MANUAL";
      ticketId: string;
    }
);

export class CheckInError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code: string
  ) {
    super(message);
    this.name = "CheckInError";
  }
}

const assignedHostFilter = (hostId?: string): Prisma.EventWhereInput =>
  hostId
    ? {
        OR: [
          { hostId },
          { hosts: { some: { hostId, status: "ACTIVE", removedAt: null } } },
        ],
      }
    : {};

function hashTicketQrToken(value: string) {
  const scannedValue = value.trim();
  const prefix = "WELVORS_TICKET:";
  const token = scannedValue.startsWith(prefix) ? scannedValue.slice(prefix.length) : scannedValue;
  if (!token) {
    throw new CheckInError(400, "Invalid QR code", "INVALID_QR_CODE");
  }
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function checkOutService(params: CheckOutInput) {
  const { businessId, eventId, eventDateId, partnerId, method } = params;
  const identifier = method === "QR"
    ? { qrTokenHash: hashTicketQrToken(params.qrToken) }
    : { ticketId: params.ticketId.trim() };

  try {
    return await prisma.$transaction(async (tx) => {
      const { event, eventDate } = await validateCheckInEvent(params, tx);
      if (event.status === "CANCELLED" || eventDate.status === "CANCELLED") {
        throw new CheckInError(400, "This event has been cancelled", "EVENT_CANCELLED");
      }

      const ticket = await tx.eventBookingTicket.findFirst({
        where: {
          ...identifier,
          booking: {
            eventId,
            eventDateId,
            event: { businessDetailsId: businessId, isDeleted: false, deletedAt: null },
          },
        },
        select: {
          id: true,
          ticketId: true,
          status: true,
          checkedInAt: true,
          checkedOutAt: true,
          cancelledAt: true,
          booking: { select: { id: true, status: true } },
        },
      });
      if (!ticket) {
        throw new CheckInError(404, "Ticket not found for this event date", "TICKET_NOT_FOUND");
      }

      const result = {
        eventId,
        eventDateId,
        ticketId: ticket.ticketId,
        status: "CHECKED_OUT" as const,
        checkedInAt: ticket.checkedInAt,
      };
      if (ticket.status === "CHECKED_OUT" && ticket.checkedOutAt) {
        return { ...result, checkedOutAt: ticket.checkedOutAt, alreadyCheckedOut: true };
      }

      if (ticket.status === "CANCELLED" || ticket.cancelledAt || ticket.booking.status === "CANCELLED") {
        throw new CheckInError(400, "This ticket has been cancelled", "TICKET_CANCELLED");
      }
      if (!ticket.checkedInAt || !["CHECKED_IN", "ATTENDED"].includes(ticket.status)) {
        throw new CheckInError(409, "Only checked-in tickets can be checked out", "TICKET_NOT_CHECKED_IN");
      }

      const checkedOutAt = new Date();
      const updated = await tx.eventBookingTicket.updateMany({
        where: {
          id: ticket.id,
          status: ticket.status,
          checkedInAt: ticket.checkedInAt,
          checkedOutAt: null,
          cancelledAt: null,
        },
        data: { status: "CHECKED_OUT", checkedOutAt },
      });
      if (updated.count !== 1) {
        throw new CheckInError(409, "Ticket status has changed. Please try again", "CHECK_OUT_CONFLICT");
      }

      const guests = await tx.eventBookingGuest.updateMany({
        where: {
          bookingTicketId: ticket.id,
          checkedInAt: { not: null },
          checkedOutAt: null,
          isNoShow: false,
        },
        data: { checkedOutAt },
      });
      await tx.eventBookingHistory.create({
        data: {
          bookingId: ticket.booking.id,
          action: "TICKET_CHECKED_OUT",
          previousStatus: ticket.booking.status,
          newStatus: ticket.booking.status,
          actorType: params.hostId ? "HOST" : "ORGANIZER",
          actorId: partnerId,
          previousData: { ticketStatus: ticket.status, checkedOutAt: null },
          newData: { ticketStatus: "CHECKED_OUT", checkedOutAt: checkedOutAt.toISOString() },
          metadata: { eventId, eventDateId, ticketId: ticket.ticketId, method, guestCount: guests.count },
        },
      });

      return { ...result, checkedOutAt, alreadyCheckedOut: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      throw new CheckInError(409, "Another attendance update is in progress. Please try again", "CHECK_OUT_CONFLICT");
    }
    throw error;
  }
}

export const verifyCheckInService = async (
  params: VerifyCheckInInput
) => {
  const {
    businessId,
    eventId,
    eventDateId,
    method,
  } = params;

  const now = new Date();

  // ==========================================
  // 1. PREPARE TICKET SEARCH CONDITION
  // ==========================================

  let ticketWhere: Prisma.EventBookingTicketWhereInput;

  if (method === "QR") {
    const qrTokenHash = hashTicketQrToken(params.qrToken);

    ticketWhere = {
      qrTokenHash,
    };
  } else {
    const ticketId = params.ticketId.trim();

    if (!ticketId) {
      throw new CheckInError(
        400,
        "Ticket ID is required",
        "TICKET_ID_REQUIRED"
      );
    }

    ticketWhere = {
      ticketId,
    };
  }

  // ==========================================
  // 2. FIND TICKET
  // ==========================================

 const ticket = await prisma.eventBookingTicket.findFirst({
  where: {
    ...ticketWhere,

    booking: {
      ...(eventId ? { eventId } : {}),
      ...(eventDateId ? { eventDateId } : {}),

      event: {
        businessDetailsId: businessId,
        isDeleted: false,
        deletedAt: null,
        ...assignedHostFilter(params.hostId),
      },
    },
  },

  select: {
    id: true,
    ticketId: true,
    ticketType: true,
    status: true,
    guestCount: true,

    // Ticket pricing
    basePrice: true,
    discountAmount: true,
    ticketAmount: true,
    platformFee: true,
    gstAmount: true,
    totalAmount: true,
    refundedAmount: true,

    // Ticket lifecycle
    issuedAt: true,
    checkedInAt: true,
    checkedOutAt: true,
    cancelledAt: true,

    // Booking details
    booking: {
      select: {
        id: true,
        userId: true,
        bookingNumber: true,
        eventId: true,
        eventDateId: true,
        ticketCount: true,

        ticketAmount: true,
        discountAmount: true,
        platformFee: true,
        gstAmount: true,
        totalAmount: true,
        paidAmount: true,

        status: true,
        paymentStatus: true,
        refundStatus: true,
        bookingSource: true,
        confirmedAt: true,
        createdAt: true,

        // Fetch user directly from EventBooking
        user: {
          select: {
            id: true,
            full_name: true,
            gender: true,
            birth_date: true,
          },
        },
      },
    },
  },
});

  if (!ticket) {
    throw new CheckInError(
      404,
      "Invalid ticket or ticket is unavailable for this organizer",
      "TICKET_NOT_FOUND"
    );
  }

  // ==========================================
  // 3. VALIDATE THE BOOKED EVENT
  // ==========================================

  const event = await prisma.event.findFirst({
    where: {
      id: ticket.booking.eventId,
      businessDetailsId: businessId,
      isDeleted: false,
      deletedAt: null,
      ...assignedHostFilter(params.hostId),
    },
    select: {
      id: true,
      title: true,
      status: true,
    },
  });

  if (!event) {
    throw new CheckInError(
      404,
      "Event not found",
      "EVENT_NOT_FOUND"
    );
  }

  if (event.status !== "PUBLISHED") {
    throw new CheckInError(
      400,
      "Check-in is not available for this event",
      "EVENT_NOT_ACTIVE"
    );
  }

  // ==========================================
  // 4. VALIDATE THE BOOKED EVENT DATE
  // ==========================================

  const eventDate = await prisma.eventDate.findFirst({
    where: {
      id: ticket.booking.eventDateId,
      eventId: event.id,
    },
    select: {
      id: true,
      startDateTime: true,
      endDateTime: true,
      gateOpensAt: true,
      timezone: true,
      status: true,
    },
  });

  if (!eventDate) {
    throw new CheckInError(
      404,
      "Event date not found",
      "EVENT_DATE_NOT_FOUND"
    );
  }

  if (eventDate.status !== "SCHEDULED") {
    throw new CheckInError(
      400,
      "Check-in is not available for this event date",
      "EVENT_DATE_NOT_ACTIVE"
    );
  }

  // ==========================================
  // 5. VALIDATE CHECK-IN TIMING
  // ==========================================

  const checkInOpensAt =
    eventDate.gateOpensAt ??
    eventDate.startDateTime;

  if (now < checkInOpensAt) {
    throw new CheckInError(
      400,
      "Check-in has not opened yet",
      "CHECK_IN_NOT_OPEN"
    );
  }

  if (
    eventDate.endDateTime &&
    now >= eventDate.endDateTime
  ) {
    throw new CheckInError(
      400,
      "Check-in is closed. Event has ended",
      "CHECK_IN_CLOSED"
    );
  }

  // ==========================================
  // 6. VALIDATE BOOKING STATUS
  // ==========================================

  const validBookingStatuses = [
    "CONFIRMED",
    "PARTIALLY_CANCELLED",
  ];

  if (
    !validBookingStatuses.includes(
      ticket.booking.status
    )
  ) {
    throw new CheckInError(
      400,
      `Booking is ${ticket.booking.status.toLowerCase()}`,
      "INVALID_BOOKING_STATUS"
    );
  }

  // ==========================================
  // 7. VALIDATE PAYMENT STATUS
  // ==========================================

  if (ticket.booking.paymentStatus !== "PAID") {
    throw new CheckInError(
      400,
      "Ticket payment is not completed",
      "PAYMENT_NOT_COMPLETED"
    );
  }

  // ==========================================
  // 8. VALIDATE REFUND STATUS
  // ==========================================

  const blockedRefundStatuses = [
    "REQUESTED",
    "PROCESSING",
    "REFUNDED",
  ];

  if (
    blockedRefundStatuses.includes(
      ticket.booking.refundStatus
    )
  ) {
    throw new CheckInError(
      400,
      "Booking has an active or completed refund",
      "BOOKING_REFUND_BLOCKED"
    );
  }

  // ==========================================
  // 9. VALIDATE TICKET STATUS
  // ==========================================

  if (ticket.status === "CANCELLED") {
    throw new CheckInError(
      400,
      "This ticket has been cancelled",
      "TICKET_CANCELLED"
    );
  }

  if (ticket.status === "EXPIRED") {
    throw new CheckInError(
      400,
      "This ticket has expired",
      "TICKET_EXPIRED"
    );
  }

 

  if (ticket.status !== "CONFIRMED") {
    throw new CheckInError(
      400,
      "Ticket is not eligible for check-in",
      "INVALID_TICKET_STATUS"
    );
  }

  // ==========================================
  // 10. VALIDATE GUEST DETAILS
  // ==========================================

 // ==========================================
// 10. VALIDATE TICKET GUEST COUNT
// ==========================================

if (ticket.guestCount <= 0) {
  throw new CheckInError(
    400,
    "Invalid ticket guest count",
    "INVALID_GUEST_COUNT"
  );
}

if (ticket.checkedInAt !== null) {
  throw new CheckInError(
    409,
    "This ticket has already been checked in",
    "ALREADY_CHECKED_IN"
  );
}

if (ticket.checkedOutAt !== null) {
  throw new CheckInError(
    409,
    "This ticket has already been checked out",
    "ALREADY_CHECKED_OUT"
  );
}

  // ==========================================
  // 11. CALCULATE GUEST ATTENDANCE
  // ==========================================

 // ==========================================
// 11. CALCULATE TICKET ATTENDANCE
// ==========================================

const totalGuests = ticket.guestCount;

const checkedInGuests =
  ticket.checkedInAt !== null
    ? ticket.guestCount
    : 0;

const pendingGuests =
  totalGuests - checkedInGuests;

// ==========================================
// CALCULATE BOOKING USER AGE
// ==========================================

const user = ticket.booking.user;

let age: number | null = null;

if (user.birth_date) {
  const birthDate = new Date(user.birth_date);

  if (
    !Number.isNaN(birthDate.getTime()) &&
    birthDate <= now
  ) {
    age =
      now.getFullYear() -
      birthDate.getFullYear();

    const monthDifference =
      now.getMonth() -
      birthDate.getMonth();

    if (
      monthDifference < 0 ||
      (
        monthDifference === 0 &&
        now.getDate() < birthDate.getDate()
      )
    ) {
      age--;
    }
  }
}

  // ==========================================
  // 12. RETURN VERIFIED TICKET
  // ==========================================

 return {
  isValid: true,

  canCheckIn: true,

  verificationMethod: method,

  // ==========================================
  // EVENT DETAILS
  // ==========================================

  event: {
    id: event.id,
    title: event.title,
    eventDateId: eventDate.id,
    startDateTime: eventDate.startDateTime,
    endDateTime: eventDate.endDateTime,
    gateOpensAt: eventDate.gateOpensAt,
    timezone: eventDate.timezone,
  },

  // ==========================================
  // BOOKING USER DETAILS
  // ==========================================

  user: {
    id: user.id,
    fullName: user.full_name,
    gender: user.gender,
    age,
  },

  // ==========================================
  // BOOKING DETAILS
  // ==========================================

  booking: {
    id: ticket.booking.id,

    userId: ticket.booking.userId,

    bookingNumber:
      ticket.booking.bookingNumber,

    ticketCount:
      ticket.booking.ticketCount,

    status: ticket.booking.status,

    paymentStatus:
      ticket.booking.paymentStatus,

    refundStatus:
      ticket.booking.refundStatus,

    bookingSource:
      ticket.booking.bookingSource,

    totalAmount:
      Number(ticket.booking.totalAmount),

    paidAmount:
      Number(ticket.booking.paidAmount),

    confirmedAt:
      ticket.booking.confirmedAt,

    createdAt:
      ticket.booking.createdAt,
  },

  // ==========================================
  // TICKET DETAILS
  // ==========================================

  ticket: {
    id: ticket.id,

    ticketId: ticket.ticketId,

    ticketType: ticket.ticketType,

    status: ticket.status,

    guestCount: ticket.guestCount,

    basePrice:
      ticket.basePrice !== null
        ? Number(ticket.basePrice)
        : null,

    discountAmount:
      Number(ticket.discountAmount),

    ticketAmount:
      Number(ticket.ticketAmount),

    platformFee:
      Number(ticket.platformFee),

    gstAmount:
      Number(ticket.gstAmount),

    totalAmount:
      ticket.totalAmount !== null
        ? Number(ticket.totalAmount)
        : null,

    refundedAmount:
      Number(ticket.refundedAmount),

    currency: "INR",

    issuedAt: ticket.issuedAt,

    checkedInAt: ticket.checkedInAt,

    checkedOutAt: ticket.checkedOutAt,

    cancelledAt: ticket.cancelledAt,
  },

  // ==========================================
  // ATTENDANCE
  // ==========================================

  attendance: {
    totalGuests,

    checkedInGuests,

    pendingGuests,

    isCheckedIn:
      ticket.checkedInAt !== null,
  },
};
};


// ==========================================
// COMMON HELPER - VALIDATE EVENT ACCESS
// ==========================================

const validateCheckInEvent = async (
  params: CheckInContext,
  db: CheckInDb = prisma
) => {
  const {
    businessId,
    eventId,
    eventDateId,
  } = params;

  const event = await db.event.findFirst({
    where: {
      id: eventId,
      businessDetailsId: businessId,
      isDeleted: false,
      deletedAt: null,
      ...assignedHostFilter(params.hostId),
    },
    select: {
      id: true,
      title: true,
      status: true,
      eventDurationType: true,
    },
  });

  if (!event) {
    throw new CheckInError(
      404,
      "Event not found",
      "EVENT_NOT_FOUND"
    );
  }

  const eventDate = await db.eventDate.findFirst({
    where: {
      id: eventDateId,
      eventId,
    },
    select: {
      id: true,
      startDateTime: true,
      endDateTime: true,
      gateOpensAt: true,
      timezone: true,
      status: true,
    },
  });

  if (!eventDate) {
    throw new CheckInError(
      404,
      "Event date not found",
      "EVENT_DATE_NOT_FOUND"
    );
  }

  return {
    event,
    eventDate,
  };
};

// ==========================================
// COMMON HELPER - CHECK-IN AVAILABILITY
// ==========================================

const getCheckInAvailability = (
  eventStatus: string,
  eventDate: {
    status: string;
    gateOpensAt: Date | null;
    startDateTime: Date;
    endDateTime: Date | null;
  },
  now: Date
) => {
  const checkInOpensAt =
    eventDate.gateOpensAt ??
    eventDate.startDateTime;

  if (
    eventStatus !== "PUBLISHED" ||
    eventDate.status !== "SCHEDULED"
  ) {
    return {
      enabled: false,
      code: "EVENT_NOT_ACTIVE",
      message: "Check-in is not available for this event",
      checkInOpensAt,
    };
  }

  if (now < checkInOpensAt) {
    return {
      enabled: false,
      code: "CHECK_IN_NOT_OPEN",
      message: "Check-in has not opened yet",
      checkInOpensAt,
    };
  }

  if (
    eventDate.endDateTime &&
    now >= eventDate.endDateTime
  ) {
    return {
      enabled: false,
      code: "CHECK_IN_CLOSED",
      message: "Check-in is closed. Event has ended",
      checkInOpensAt,
    };
  }

  return {
    enabled: true,
    code: null,
    message: "Check-in is open",
    checkInOpensAt,
  };
};

// ==========================================
// COMMON HELPER - BASE GUEST FILTER
// ==========================================

const buildCheckInGuestWhere = (
  params: CheckInContext
): Prisma.EventBookingGuestWhereInput => {
  return {
    bookingTicket: {
      status: {
        in: [
          "CONFIRMED",
          "CHECKED_IN",
          "CHECKED_OUT",
          "ATTENDED",
          "NO_SHOW",
        ],
      },

      booking: {
        eventId: params.eventId,
        eventDateId: params.eventDateId,

        status: {
          in: [
            "CONFIRMED",
            "PARTIALLY_CANCELLED",
            "ATTENDED",
            "COMPLETED",
          ],
        },

        paymentStatus: "PAID",

        refundStatus: {
          notIn: [
            "REQUESTED",
            "PROCESSING",
            "REFUNDED",
          ],
        },

        event: {
          businessDetailsId: params.businessId,
          isDeleted: false,
          deletedAt: null,
        },
      },
    },
  };
};

// ==========================================
// COMMON HELPER - PENDING GUEST FILTER
// ==========================================

const pendingGuestWhere:
  Prisma.EventBookingGuestWhereInput = {
    checkedInAt: null,
    checkedOutAt: null,
    isNoShow: false,

    bookingTicket: {
      status: "CONFIRMED",
    },
  };

// ==========================================
// COMMON HELPER - ATTENDANCE COUNTS
// ==========================================

const getCheckInCounts = async (
  params: CheckInContext,
  db: CheckInDb = prisma
) => {
  const baseWhere = buildCheckInGuestWhere(params);

  const [
    totalGuests,
    checkedIn,
    stillToArrive,
    noShow,
  ] = await Promise.all([
    db.eventBookingGuest.count({
      where: baseWhere,
    }),

    db.eventBookingGuest.count({
      where: {
        AND: [
          baseWhere,
          {
            checkedInAt: {
              not: null,
            },
          },
        ],
      },
    }),

    db.eventBookingGuest.count({
      where: {
        AND: [
          baseWhere,
          pendingGuestWhere,
        ],
      },
    }),

    db.eventBookingGuest.count({
      where: {
        AND: [
          baseWhere,
          {
            checkedInAt: null,

            OR: [
              {
                isNoShow: true,
              },
              {
                bookingTicket: {
                  status: "NO_SHOW",
                },
              },
            ],
          },
        ],
      },
    }),
  ]);

  return {
    totalGuests,
    checkedIn,
    stillToArrive,
    noShow,

    checkInPercentage:
      totalGuests > 0
        ? Math.round(
            (checkedIn / totalGuests) * 100
          )
        : 0,
  };
};

// ==========================================
// 1. GET CHECK-IN SUMMARY SERVICE
// ==========================================

export const getCheckInSummaryService = async (
  params: CheckInContext
) => {
  const {
    event,
    eventDate,
  } = await validateCheckInEvent(params);

  const now = new Date();

  const availability = getCheckInAvailability(
    event.status,
    eventDate,
    now
  );

  const counts = await getCheckInCounts(params);

  return {
    eventId: event.id,
    eventDateId: eventDate.id,

    title: event.title,
    eventDurationType: event.eventDurationType,

    eventStatus: event.status,
    eventDateStatus: eventDate.status,

    startDateTime: eventDate.startDateTime,
    endDateTime: eventDate.endDateTime,
    gateOpensAt: eventDate.gateOpensAt,
    timezone: eventDate.timezone,

    checkInEnabled: availability.enabled,
    checkInOpensAt: availability.checkInOpensAt,
    checkInMessage: availability.message,

    ...counts,

    checkedInLabel:
      `${counts.checkedIn} / ${counts.totalGuests}`,
  };
};

// ==========================================
// 2. GET CHECK-IN GUEST LIST SERVICE
// ==========================================

export const getCheckInGuestsService = async (
  params: GetCheckInGuestsInput
) => {
  const {
    type,
    search,
    page,
    limit,
  } = params;

  const {
    event,
    eventDate,
  } = await validateCheckInEvent(params);

  const availability = getCheckInAvailability(
    event.status,
    eventDate,
    new Date()
  );

  const skip = (page - 1) * limit;

  const baseWhere = buildCheckInGuestWhere(params);

  const conditions:
    Prisma.EventBookingGuestWhereInput[] = [
      baseWhere,
    ];

  // ==========================================
  // FILTER BY ATTENDANCE TYPE
  // ==========================================

  if (type === "checked_in") {
    conditions.push({
      checkedInAt: {
        not: null,
      },
    });
  }

  if (type === "pending") {
    conditions.push(pendingGuestWhere);
  }

  // ==========================================
  // SEARCH FILTER
  // ==========================================

  const searchValue = search?.trim();

  if (searchValue) {
    conditions.push({
      OR: [
        {
          fullName: {
            contains: searchValue,
            mode: "insensitive",
          },
        },
        {
          bookingTicket: {
            ticketId: {
              contains: searchValue,
              mode: "insensitive",
            },
          },
        },
        {
          bookingTicket: {
            booking: {
              bookingNumber: {
                contains: searchValue,
                mode: "insensitive",
              },
            },
          },
        },
      ],
    });
  }

  const where: Prisma.EventBookingGuestWhereInput = {
    AND: conditions,
  };

  // ==========================================
  // FETCH GUESTS AND COUNTS
  // ==========================================

  const [
    guests,
    total,
    counts,
  ] = await Promise.all([
    prisma.eventBookingGuest.findMany({
      where,

      skip,
      take: limit,

      orderBy: [
        {
          fullName: "asc",
        },
        {
          id: "asc",
        },
      ],

      select: {
        id: true,
        userId: true,
        fullName: true,
        gender: true,
        age: true,
        isPrimaryGuest: true,

        checkedInAt: true,
        checkedOutAt: true,
        isNoShow: true,

        bookingTicket: {
          select: {
            id: true,
            ticketId: true,
            ticketType: true,
            status: true,
            guestCount: true,

            booking: {
              select: {
                id: true,
                bookingNumber: true,
                status: true,
                paymentStatus: true,
              },
            },
          },
        },
      },
    }),

    prisma.eventBookingGuest.count({
      where,
    }),

    getCheckInCounts(params),
  ]);

  // ==========================================
  // FORMAT GUEST LIST
  // ==========================================

  const items = guests.map((guest) => {
    const isCheckedIn =
      guest.checkedInAt !== null;

    const isCheckedOut =
      guest.checkedOutAt !== null;

    const isNoShow =
      guest.isNoShow ||
      guest.bookingTicket.status === "NO_SHOW";

    let attendanceStatus = "PENDING";

    if (isCheckedOut) {
      attendanceStatus = "CHECKED_OUT";
    } else if (isCheckedIn) {
      attendanceStatus = "CHECKED_IN";
    } else if (isNoShow) {
      attendanceStatus = "NO_SHOW";
    }

    const canCheckIn =
      availability.enabled &&
      !isCheckedIn &&
      !isCheckedOut &&
      !isNoShow &&
      guest.bookingTicket.status === "CONFIRMED" &&
      [
        "CONFIRMED",
        "PARTIALLY_CANCELLED",
      ].includes(
        guest.bookingTicket.booking.status
      );

    return {
      guestId: guest.id,
      userId: guest.userId,

      fullName: guest.fullName,
      gender: guest.gender,
      age: guest.age,

      isPrimaryGuest: guest.isPrimaryGuest,

      ticket: {
        id: guest.bookingTicket.id,
        ticketId: guest.bookingTicket.ticketId,
        ticketType: guest.bookingTicket.ticketType,
        status: guest.bookingTicket.status,
        guestCount: guest.bookingTicket.guestCount,
      },

      booking: {
        id: guest.bookingTicket.booking.id,
        bookingNumber:
          guest.bookingTicket.booking.bookingNumber,
        paymentStatus:
          guest.bookingTicket.booking.paymentStatus,
      },

      attendanceStatus,
      isCheckedIn,
      isCheckedOut,
      isNoShow,

      checkedInAt: guest.checkedInAt,
      checkedOutAt: guest.checkedOutAt,

      canCheckIn,
    };
  });

  return {
    eventId: event.id,
    eventDateId: eventDate.id,
    title: event.title,

    checkInEnabled: availability.enabled,

    counts: {
      all: counts.totalGuests,
      checkedIn: counts.checkedIn,
      pending: counts.stillToArrive,
      noShow: counts.noShow,
    },

    filters: {
      type,
      search: searchValue || null,
    },

    items,

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

// ==========================================
// 3. CONFIRM GUEST CHECK-IN SERVICE
// ==========================================

export const confirmCheckInService = async (
  params: ConfirmCheckInInput
) => {
  const {
    businessId,
    partnerId,
    eventId,
    eventDateId,
    ticketId,
    method,
  } = params;

  // ==========================================
  // 1. PREPARE TICKET SEARCH CONDITION
  // ==========================================

  const normalizedTicketId = ticketId.trim();

  if (!normalizedTicketId) {
    throw new CheckInError(
      400,
      "Ticket ID is required",
      "TICKET_ID_REQUIRED"
    );
  }

  let ticketWhere: Prisma.EventBookingTicketWhereInput = {
    ticketId: normalizedTicketId,
  };

  // ==========================================
  // 2. PREPARE QR VERIFICATION
  // ==========================================

  if (method === "QR") {
    const qrTokenHash = hashTicketQrToken(params.qrToken);

    ticketWhere = {
      ticketId: normalizedTicketId,
      qrTokenHash,
    };
  }

  // ==========================================
  // 3. DATABASE TRANSACTION
  // ==========================================

  try {
    return await prisma.$transaction(
      async (tx) => {
        const now = new Date();

        // ==========================================
        // STEP 1 - VALIDATE EVENT OWNERSHIP
        // ==========================================

        const { event, eventDate } =
          await validateCheckInEvent(
            {
              businessId,
              hostId: params.hostId,
              eventId,
              eventDateId,
            },
            tx
          );

        // ==========================================
        // STEP 2 - VALIDATE CHECK-IN TIMING
        // ==========================================

        const availability =
          getCheckInAvailability(
            event.status,
            eventDate,
            now
          );

        if (!availability.enabled) {
          throw new CheckInError(
            400,
            availability.message,
            availability.code ??
              "CHECK_IN_NOT_AVAILABLE"
          );
        }

        // ==========================================
        // STEP 3 - FIND TICKET
        // ==========================================

        const ticket =
          await tx.eventBookingTicket.findFirst({
            where: {
              ...ticketWhere,

              booking: {
                eventId,
                eventDateId,

                event: {
                  businessDetailsId: businessId,
                  isDeleted: false,
                  deletedAt: null,
                },
              },
            },

            select: {
              id: true,
              ticketId: true,
              ticketType: true,
              status: true,
              guestCount: true,

              // Pricing
              basePrice: true,
              discountAmount: true,
              ticketAmount: true,
              platformFee: true,
              gstAmount: true,
              totalAmount: true,
              refundedAmount: true,

              // Lifecycle
              issuedAt: true,
              checkedInAt: true,
              checkedOutAt: true,
              cancelledAt: true,

              // Booking details
              booking: {
                select: {
                  id: true,
                  userId: true,
                  bookingNumber: true,
                  ticketCount: true,

                  status: true,
                  paymentStatus: true,
                  refundStatus: true,
                  bookingSource: true,

                  totalAmount: true,
                  paidAmount: true,

                  confirmedAt: true,
                  createdAt: true,

                  // Booking user details
                  user: {
                    select: {
                      id: true,
                      full_name: true,
                      gender: true,
                      birth_date: true,
                    },
                  },
                },
              },
            },
          });

        if (!ticket) {
          throw new CheckInError(
            404,
            "Invalid ticket or ticket does not belong to this event date",
            "TICKET_NOT_FOUND"
          );
        }

        // ==========================================
        // STEP 4 - VALIDATE BOOKING STATUS
        // ==========================================

        const validBookingStatuses = [
          "CONFIRMED",
          "PARTIALLY_CANCELLED",
        ];

        if (
          !validBookingStatuses.includes(
            ticket.booking.status
          )
        ) {
          throw new CheckInError(
            400,
            "Booking is not eligible for check-in",
            "INVALID_BOOKING_STATUS"
          );
        }

        // ==========================================
        // STEP 5 - VALIDATE PAYMENT STATUS
        // ==========================================

        if (
          ticket.booking.paymentStatus !== "PAID"
        ) {
          throw new CheckInError(
            400,
            "Ticket payment is not completed",
            "PAYMENT_NOT_COMPLETED"
          );
        }

        // ==========================================
        // STEP 6 - VALIDATE REFUND STATUS
        // ==========================================

        const blockedRefundStatuses = [
          "REQUESTED",
          "PROCESSING",
          "REFUNDED",
        ];

        if (
          blockedRefundStatuses.includes(
            ticket.booking.refundStatus
          )
        ) {
          throw new CheckInError(
            400,
            "Booking has an active or completed refund",
            "BOOKING_REFUND_BLOCKED"
          );
        }

        // ==========================================
        // STEP 7 - VALIDATE TICKET STATUS
        // ==========================================

        if (
          ticket.status === "CANCELLED" ||
          ticket.cancelledAt !== null
        ) {
          throw new CheckInError(
            400,
            "This ticket has been cancelled",
            "TICKET_CANCELLED"
          );
        }

        if (ticket.status === "EXPIRED") {
          throw new CheckInError(
            400,
            "This ticket has expired",
            "TICKET_EXPIRED"
          );
        }

        if (
          ticket.status === "CHECKED_IN" ||
          ticket.status === "CHECKED_OUT" ||
          ticket.status === "ATTENDED" ||
          ticket.checkedInAt !== null ||
          ticket.checkedOutAt !== null
        ) {
          throw new CheckInError(
            409,
            "This ticket has already been used",
            "ALREADY_CHECKED_IN"
          );
        }

        if (ticket.status !== "CONFIRMED") {
          throw new CheckInError(
            400,
            "Ticket is not eligible for check-in",
            "INVALID_TICKET_STATUS"
          );
        }

        // ==========================================
        // STEP 8 - VALIDATE GUEST COUNT
        // ==========================================

        if (
          !Number.isInteger(ticket.guestCount) ||
          ticket.guestCount <= 0
        ) {
          throw new CheckInError(
            400,
            "Invalid ticket guest count",
            "INVALID_GUEST_COUNT"
          );
        }

        // ==========================================
        // STEP 9 - UPDATE TICKET CHECK-IN
        // ==========================================

        const updatedTicket =
          await tx.eventBookingTicket.updateMany({
            where: {
              id: ticket.id,

              status: "CONFIRMED",

              checkedInAt: null,

              checkedOutAt: null,

              cancelledAt: null,
            },

            data: {
              status: "CHECKED_IN",

              checkedInAt: now,
            },
          });

        // Prevent duplicate concurrent check-ins

        if (updatedTicket.count !== 1) {
          throw new CheckInError(
            409,
            "Ticket status has changed. Please scan again",
            "CHECK_IN_CONFLICT"
          );
        }

        // ==========================================
        // STEP 10 - CREATE CHECK-IN HISTORY
        // ==========================================

        await tx.eventBookingHistory.create({
          data: {
            bookingId: ticket.booking.id,

            action: "TICKET_CHECKED_IN",

            previousStatus: ticket.booking.status,

            newStatus: ticket.booking.status,

            actorType: params.hostId ? "HOST" : "ORGANIZER",

            actorId: partnerId,

            description:
              `${ticket.guestCount} guest(s) checked in successfully`,

            previousData: {
              ticketStatus: ticket.status,

              checkedInAt: null,
            },

            newData: {
              ticketStatus: "CHECKED_IN",

              checkedInAt: now.toISOString(),
            },

            metadata: {
              eventId,

              eventDateId,

              ticketId: ticket.ticketId,

              bookingTicketId: ticket.id,

              method,

              checkedInGuestCount:
                ticket.guestCount,

              allGuestsCheckedIn: true,
            },
          },
        });

        // ==========================================
        // STEP 11 - CALCULATE EVENT ATTENDANCE
        // ==========================================

        const baseWhere:
          Prisma.EventBookingTicketWhereInput = {
            status: {
              in: [
                "CONFIRMED",
                "CHECKED_IN",
                "CHECKED_OUT",
                "ATTENDED",
                "NO_SHOW",
              ],
            },

            cancelledAt: null,

            booking: {
              eventId,

              eventDateId,

              status: {
                in: [
                  "CONFIRMED",
                  "PARTIALLY_CANCELLED",
                  "ATTENDED",
                  "COMPLETED",
                ],
              },

              paymentStatus: "PAID",

              refundStatus: {
                notIn: [
                  "REQUESTED",
                  "PROCESSING",
                  "REFUNDED",
                ],
              },

              event: {
                businessDetailsId: businessId,

                isDeleted: false,

                deletedAt: null,
              },
            },
          };

        const [
          totalResult,
          checkedInResult,
          pendingResult,
          noShowResult,
        ] = await Promise.all([
          // Total guests

          tx.eventBookingTicket.aggregate({
            where: baseWhere,

            _sum: {
              guestCount: true,
            },
          }),

          // Checked-in guests

          tx.eventBookingTicket.aggregate({
            where: {
              AND: [
                baseWhere,
                {
                  checkedInAt: {
                    not: null,
                  },
                },
              ],
            },

            _sum: {
              guestCount: true,
            },
          }),

          // Guests still to arrive

          tx.eventBookingTicket.aggregate({
            where: {
              AND: [
                baseWhere,
                {
                  status: "CONFIRMED",

                  checkedInAt: null,

                  checkedOutAt: null,
                },
              ],
            },

            _sum: {
              guestCount: true,
            },
          }),

          // No-show guests

          tx.eventBookingTicket.aggregate({
            where: {
              AND: [
                baseWhere,
                {
                  status: "NO_SHOW",

                  checkedInAt: null,
                },
              ],
            },

            _sum: {
              guestCount: true,
            },
          }),
        ]);

        const totalGuests =
          totalResult._sum.guestCount ?? 0;

        const checkedIn =
          checkedInResult._sum.guestCount ?? 0;

        const stillToArrive =
          pendingResult._sum.guestCount ?? 0;

        const noShow =
          noShowResult._sum.guestCount ?? 0;

        const checkInPercentage =
          totalGuests > 0
            ? Math.round(
                (checkedIn / totalGuests) * 100
              )
            : 0;

        // ==========================================
        // STEP 12 - CALCULATE BOOKING USER AGE
        // ==========================================

        const user = ticket.booking.user;

        let age: number | null = null;

        if (user.birth_date) {
          const birthDate = new Date(
            user.birth_date
          );

          if (
            !Number.isNaN(birthDate.getTime()) &&
            birthDate <= now
          ) {
            age =
              now.getFullYear() -
              birthDate.getFullYear();

            const monthDifference =
              now.getMonth() -
              birthDate.getMonth();

            if (
              monthDifference < 0 ||
              (
                monthDifference === 0 &&
                now.getDate() <
                  birthDate.getDate()
              )
            ) {
              age--;
            }
          }
        }

        // ==========================================
        // STEP 13 - RETURN SUCCESS RESPONSE
        // ==========================================

        return {
          isCheckedIn: true,

          canCheckIn: false,

          method,

          // Event details

          event: {
            id: event.id,

            title: event.title,

            eventDateId: eventDate.id,

            startDateTime:
              eventDate.startDateTime,

            endDateTime:
              eventDate.endDateTime,

            gateOpensAt:
              eventDate.gateOpensAt,

            timezone: eventDate.timezone,
          },

          // Booking user details

          user: {
            id: user.id,

            fullName: user.full_name,

            gender: user.gender,

            age,
          },

          // Booking details

          booking: {
            id: ticket.booking.id,

            userId: ticket.booking.userId,

            bookingNumber:
              ticket.booking.bookingNumber,

            ticketCount:
              ticket.booking.ticketCount,

            status: ticket.booking.status,

            paymentStatus:
              ticket.booking.paymentStatus,

            refundStatus:
              ticket.booking.refundStatus,

            bookingSource:
              ticket.booking.bookingSource,

            totalAmount:
              Number(ticket.booking.totalAmount),

            paidAmount:
              Number(ticket.booking.paidAmount),

            confirmedAt:
              ticket.booking.confirmedAt,

            createdAt:
              ticket.booking.createdAt,
          },

          // Ticket details

          ticket: {
            id: ticket.id,

            ticketId: ticket.ticketId,

            ticketType: ticket.ticketType,

            status: "CHECKED_IN",

            guestCount: ticket.guestCount,

            basePrice:
              ticket.basePrice !== null
                ? Number(ticket.basePrice)
                : null,

            discountAmount:
              Number(ticket.discountAmount),

            ticketAmount:
              Number(ticket.ticketAmount),

            platformFee:
              Number(ticket.platformFee),

            gstAmount:
              Number(ticket.gstAmount),

            totalAmount:
              ticket.totalAmount !== null
                ? Number(ticket.totalAmount)
                : null,

            refundedAmount:
              Number(ticket.refundedAmount),

            currency: "INR",

            issuedAt: ticket.issuedAt,

            checkedInAt: now,

            checkedOutAt: null,

            cancelledAt: ticket.cancelledAt,

            allGuestsCheckedIn: true,
          },

          // Current ticket attendance

          attendance: {
            totalGuests: ticket.guestCount,

            checkedInGuests: ticket.guestCount,

            pendingGuests: 0,

            isCheckedIn: true,
          },

          // Overall event attendance

          summary: {
            totalGuests,

            checkedIn,

            stillToArrive,

            noShow,

            checkInPercentage,

            checkedInLabel:
              `${checkedIn} / ${totalGuests}`,
          },
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,

        maxWait: 5000,

        timeout: 15000,
      }
    );
  } catch (error) {
    // Handle concurrent transaction conflict

    if (
      error instanceof
        Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      throw new CheckInError(
        409,
        "Another check-in is being processed. Please scan again",
        "CHECK_IN_CONFLICT"
      );
    }

    throw error;
  }
};
