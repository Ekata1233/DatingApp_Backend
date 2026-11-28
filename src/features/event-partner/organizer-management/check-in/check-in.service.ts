    import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import { CheckInContext, CheckInDb, ConfirmCheckInInput, GetCheckInGuestsInput } from "./check-in.types";

type VerifyCheckInInput = {
  businessId: string;
  eventId: string;
  eventDateId: string;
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
  // 1. VALIDATE EVENT OWNERSHIP
  // ==========================================

  const event = await prisma.event.findFirst({
    where: {
      id: eventId,
      businessDetailsId: businessId,
      isDeleted: false,
      deletedAt: null,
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
  // 2. VALIDATE EVENT DATE
  // ==========================================

  const eventDate = await prisma.eventDate.findFirst({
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

  if (eventDate.status !== "SCHEDULED") {
    throw new CheckInError(
      400,
      "Check-in is not available for this event date",
      "EVENT_DATE_NOT_ACTIVE"
    );
  }

  // ==========================================
  // 3. VALIDATE CHECK-IN TIMING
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
  // 4. PREPARE TICKET SEARCH CONDITION
  // ==========================================

  let ticketWhere: Prisma.EventBookingTicketWhereInput;

  if (method === "QR") {
    const scannedValue = params.qrToken.trim();

    const qrToken = scannedValue.startsWith(
      "WELVORS_TICKET:"
    )
      ? scannedValue.slice("WELVORS_TICKET:".length)
      : scannedValue;

    if (!qrToken) {
      throw new CheckInError(
        400,
        "Invalid QR code",
        "INVALID_QR_CODE"
      );
    }

    const qrTokenHash = crypto
      .createHash("sha256")
      .update(qrToken)
      .digest("hex");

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
  // 5. FIND TICKET
  // ==========================================

  const ticket = await prisma.eventBookingTicket.findFirst({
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
      issuedAt: true,
      checkedInAt: true,
      checkedOutAt: true,

      booking: {
        select: {
          id: true,
          bookingNumber: true,
          eventId: true,
          eventDateId: true,
          status: true,
          paymentStatus: true,
          refundStatus: true,
        },
      },

      guests: {
        select: {
          id: true,
          userId: true,
          fullName: true,
          gender: true,
          isPrimaryGuest: true,
          checkedInAt: true,
          checkedOutAt: true,
          isNoShow: true,
        },

        orderBy: {
          isPrimaryGuest: "desc",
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

  if (
    ticket.status === "CHECKED_IN" ||
    ticket.status === "CHECKED_OUT" ||
    ticket.status === "ATTENDED"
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
  // 10. VALIDATE GUEST DETAILS
  // ==========================================

  if (
    ticket.guests.length === 0 ||
    ticket.guests.length !== ticket.guestCount
  ) {
    throw new CheckInError(
      400,
      "Guest details are missing or incomplete",
      "INVALID_GUEST_DETAILS"
    );
  }

  // ==========================================
  // 11. CALCULATE GUEST ATTENDANCE
  // ==========================================

  const totalGuests = ticket.guests.length;

  const checkedInGuests = ticket.guests.filter(
    (guest) => guest.checkedInAt !== null
  ).length;

  const pendingGuests = ticket.guests.filter(
    (guest) =>
      guest.checkedInAt === null &&
      guest.checkedOutAt === null &&
      !guest.isNoShow
  ).length;

  if (pendingGuests === 0) {
    throw new CheckInError(
      409,
      "No guests are eligible for check-in",
      "NO_PENDING_GUESTS"
    );
  }

  // ==========================================
  // 12. RETURN VERIFIED TICKET
  // ==========================================

  return {
    isValid: true,
    canCheckIn: true,
    verificationMethod: method,

    event: {
      id: event.id,
      title: event.title,
      eventDateId: eventDate.id,
      startDateTime: eventDate.startDateTime,
      endDateTime: eventDate.endDateTime,
      gateOpensAt: eventDate.gateOpensAt,
      timezone: eventDate.timezone,
    },

    booking: {
      id: ticket.booking.id,
      bookingNumber: ticket.booking.bookingNumber,
      status: ticket.booking.status,
      paymentStatus: ticket.booking.paymentStatus,
    },

    ticket: {
      id: ticket.id,
      ticketId: ticket.ticketId,
      ticketType: ticket.ticketType,
      status: ticket.status,
      guestCount: ticket.guestCount,
      issuedAt: ticket.issuedAt,
      checkedInAt: ticket.checkedInAt,
    },

    attendance: {
      totalGuests,
      checkedInGuests,
      pendingGuests,
    },

    guests: ticket.guests.map((guest) => ({
      guestId: guest.id,
      userId: guest.userId,
      fullName: guest.fullName,
      gender: guest.gender,
      isPrimaryGuest: guest.isPrimaryGuest,

      isCheckedIn: guest.checkedInAt !== null,

      checkedInAt: guest.checkedInAt,
      checkedOutAt: guest.checkedOutAt,

      canCheckIn:
        guest.checkedInAt === null &&
        guest.checkedOutAt === null &&
        !guest.isNoShow,
    })),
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

  const guestIds = [
    ...new Set(params.guestIds),
  ];

  if (guestIds.length === 0) {
    throw new CheckInError(
      400,
      "At least one guest is required",
      "GUEST_REQUIRED"
    );
  }

  // ==========================================
  // PREPARE QR VERIFICATION
  // ==========================================

  let qrTokenHash: string | undefined;

  if (method === "QR") {
    const scannedValue = params.qrToken.trim();

    const qrToken = scannedValue.startsWith(
      "WELVORS_TICKET:"
    )
      ? scannedValue.slice(
          "WELVORS_TICKET:".length
        )
      : scannedValue;

    if (!qrToken) {
      throw new CheckInError(
        400,
        "Invalid QR code",
        "INVALID_QR_CODE"
      );
    }

    qrTokenHash = crypto
      .createHash("sha256")
      .update(qrToken)
      .digest("hex");
  }

  // ==========================================
  // DATABASE TRANSACTION
  // ==========================================

  try {
    return await prisma.$transaction(
      async (tx) => {
        const now = new Date();

        // ==========================================
        // STEP 1 - VALIDATE EVENT OWNERSHIP
        // ==========================================

        const {
          event,
          eventDate,
        } = await validateCheckInEvent(
          {
            businessId,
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
              ticketId,

              ...(method === "QR"
                ? {
                    qrTokenHash,
                  }
                : {}),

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
              checkedInAt: true,
              checkedOutAt: true,

              booking: {
                select: {
                  id: true,
                  status: true,
                  paymentStatus: true,
                  refundStatus: true,
                },
              },

              guests: {
                select: {
                  id: true,
                  fullName: true,
                  checkedInAt: true,
                  checkedOutAt: true,
                  isNoShow: true,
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

        if (
          ![
            "CONFIRMED",
            "PARTIALLY_CANCELLED",
          ].includes(ticket.booking.status)
        ) {
          throw new CheckInError(
            400,
            "Booking is not eligible for check-in",
            "INVALID_BOOKING_STATUS"
          );
        }

        // ==========================================
        // STEP 5 - VALIDATE PAYMENT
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

        if (
          [
            "REQUESTED",
            "PROCESSING",
            "REFUNDED",
          ].includes(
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
          [
            "CHECKED_IN",
            "CHECKED_OUT",
            "ATTENDED",
          ].includes(ticket.status)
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

        if (
          ticket.guests.length === 0 ||
          ticket.guests.length !== ticket.guestCount
        ) {
          throw new CheckInError(
            400,
            "Guest details are missing or incomplete",
            "INVALID_GUEST_DETAILS"
          );
        }

        // ==========================================
        // STEP 8 - VALIDATE SELECTED GUESTS
        // ==========================================

        const selectedGuests =
          ticket.guests.filter((guest) =>
            guestIds.includes(guest.id)
          );

        if (
          selectedGuests.length !== guestIds.length
        ) {
          throw new CheckInError(
            400,
            "One or more guests do not belong to this ticket",
            "INVALID_GUEST_SELECTION"
          );
        }

        const alreadyCheckedIn =
          selectedGuests.filter(
            (guest) => guest.checkedInAt !== null
          );

        if (alreadyCheckedIn.length > 0) {
          throw new CheckInError(
            409,
            `${alreadyCheckedIn
              .map((guest) => guest.fullName)
              .join(", ")} already checked in`,
            "GUEST_ALREADY_CHECKED_IN"
          );
        }

        const invalidGuests =
          selectedGuests.filter(
            (guest) =>
              guest.isNoShow ||
              guest.checkedOutAt !== null
          );

        if (invalidGuests.length > 0) {
          throw new CheckInError(
            400,
            "One or more guests are not eligible for check-in",
            "INVALID_GUEST_STATUS"
          );
        }

        // ==========================================
        // STEP 9 - UPDATE GUEST ATTENDANCE
        // ==========================================

        const updatedGuests =
          await tx.eventBookingGuest.updateMany({
            where: {
              id: {
                in: guestIds,
              },

              bookingTicketId: ticket.id,

              checkedInAt: null,
              checkedOutAt: null,
              isNoShow: false,
            },

            data: {
              checkedInAt: now,
            },
          });

        // Prevent duplicate concurrent check-ins

        if (
          updatedGuests.count !== guestIds.length
        ) {
          throw new CheckInError(
            409,
            "Guest attendance has changed. Please scan again",
            "CHECK_IN_CONFLICT"
          );
        }

        // ==========================================
        // STEP 10 - CALCULATE TICKET ATTENDANCE
        // ==========================================

        const checkedInGuests =
          await tx.eventBookingGuest.count({
            where: {
              bookingTicketId: ticket.id,

              checkedInAt: {
                not: null,
              },
            },
          });

        const allGuestsCheckedIn =
          checkedInGuests === ticket.guestCount;

        // ==========================================
        // STEP 11 - UPDATE TICKET STATUS
        // ==========================================

        const updatedTicket =
          await tx.eventBookingTicket.updateMany({
            where: {
              id: ticket.id,
              status: "CONFIRMED",
            },

            data: {
              checkedInAt:
                ticket.checkedInAt ?? now,

              status: allGuestsCheckedIn
                ? "CHECKED_IN"
                : "CONFIRMED",
            },
          });

        if (updatedTicket.count !== 1) {
          throw new CheckInError(
            409,
            "Ticket status has changed. Please scan again",
            "TICKET_STATUS_CONFLICT"
          );
        }

        // ==========================================
        // STEP 12 - CREATE CHECK-IN HISTORY
        // ==========================================

        await tx.eventBookingHistory.create({
          data: {
            bookingId: ticket.booking.id,

            action: "GUEST_CHECKED_IN",

            previousStatus: ticket.booking.status,
            newStatus: ticket.booking.status,

            actorType: "ORGANIZER",
            actorId: partnerId,

            description:
              `${updatedGuests.count} guest(s) checked in successfully`,

            previousData: {
              ticketStatus: ticket.status,
              guestIds,
            },

            newData: {
              ticketStatus: allGuestsCheckedIn
                ? "CHECKED_IN"
                : "CONFIRMED",

              checkedInAt: now.toISOString(),
            },

            metadata: {
              eventId,
              eventDateId,

              ticketId: ticket.ticketId,
              bookingTicketId: ticket.id,

              method,
              guestIds,

              checkedInGuestCount:
                updatedGuests.count,

              allGuestsCheckedIn,
            },
          },
        });

        // ==========================================
        // STEP 13 - GET UPDATED EVENT SUMMARY
        // ==========================================

        const summary = await getCheckInCounts(
          {
            businessId,
            eventId,
            eventDateId,
          },
          tx
        );

        // ==========================================
        // STEP 14 - RETURN RESPONSE
        // ==========================================

        return {
          eventId,
          eventDateId,
          eventTitle: event.title,

          method,

          ticket: {
            id: ticket.id,
            ticketId: ticket.ticketId,
            ticketType: ticket.ticketType,

            status: allGuestsCheckedIn
              ? "CHECKED_IN"
              : "CONFIRMED",

            guestCount: ticket.guestCount,

            allGuestsCheckedIn,

            checkedInAt:
              ticket.checkedInAt ?? now,
          },

          checkedInGuests: selectedGuests.map(
            (guest) => ({
              guestId: guest.id,
              fullName: guest.fullName,
              isCheckedIn: true,
              checkedInAt: now,
            })
          ),

          attendance: {
            totalGuests: ticket.guestCount,
            checkedInGuests,

            remainingGuests:
              ticket.guestCount -
              checkedInGuests,
          },

          summary: {
            ...summary,

            checkedInLabel:
              `${summary.checkedIn} / ${summary.totalGuests}`,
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
    // Concurrent transaction conflict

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