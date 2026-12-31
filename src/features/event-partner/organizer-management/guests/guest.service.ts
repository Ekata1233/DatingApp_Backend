import { differenceInYears } from "date-fns";

import { guestSummary } from "../../../event/bookingGuest";
import {
  Prisma,
  EventBookingStatus,
  EventBookingPaymentStatus,
  EventTicketStatus,
} from "@prisma/client";

import {
  GetGuestListParams,
  GuestListItem,
  GuestAttendanceStatus,
  GuestPermissions,
  GuestGenderCounts,
} from "./guest.types";
import { prisma } from "../../../../prisma/prismaClient";

// ========================================
// CUSTOM ERROR
// ========================================

export class GuestListError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "GuestListError";
  }
}

export const validateGuestListAccess = async (
  params: Pick<GetGuestListParams, "partnerId" | "businessId" | "role" | "eventId">,
): Promise<GuestPermissions> => {
  const { partnerId, businessId, role, eventId } = params;

  // Organizer has full guest management access
  if (role === "ORGANIZER") {
    return {
      canViewGuestList: true,
      canCheckInGuests: true,
    };
  }

  // Only organizer and host are allowed
  if (role !== "HOST") {
    throw new GuestListError("Access denied", 403);
  }

  // Find authenticated host
  const host = await prisma.host.findFirst({
    where: {
      partnerId,
      businessId,
    },

    select: {
      id: true,
      status: true,
      onboardingCompleted: true,
      removedAt: true,
      canViewGuestList: true,
      canCheckInGuests: true,
    },
  });

  if (!host) {
    throw new GuestListError("Host profile not found", 403);
  }

  // Validate host account status
  if (host.status !== "ACTIVE" || host.removedAt !== null) {
    throw new GuestListError("Host account is not active", 403);
  }

  // Validate onboarding
  if (!host.onboardingCompleted) {
    throw new GuestListError("Please complete host onboarding", 403);
  }

  // Validate guest list permission
  if (!host.canViewGuestList) {
    throw new GuestListError(
      "You do not have permission to view the guest list",
      403,
    );
  }

  // Validate event assignment
  const assignedEvent = await prisma.event.findFirst({
    where: {
      id: eventId,
      businessDetailsId: businessId,
      isDeleted: false,
      deletedAt: null,

      hostId: host.id,
    },

    select: {
      id: true,
    },
  });

  if (!assignedEvent) {
    throw new GuestListError("You are not assigned to this event", 403);
  }

  return {
    canViewGuestList: host.canViewGuestList,
    canCheckInGuests: host.canCheckInGuests,
  };
};

// ========================================
// GET INITIALS
// ========================================

const getInitials = (fullName: string): string => {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((name) => name.charAt(0).toUpperCase())
    .join("");
};

// ========================================
// GET BOOKING LABEL - IST
// ========================================

const getBookedLabel = (bookedAt: Date): string => {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const today = formatter.format(new Date());
  const bookingDay = formatter.format(bookedAt);

  const difference = Math.floor(
    (new Date(`${today}T00:00:00Z`).getTime() -
      new Date(`${bookingDay}T00:00:00Z`).getTime()) /
      86400000,
  );

  if (difference <= 0) {
    return "Today";
  }

  if (difference === 1) {
    return "Yesterday";
  }

  return `${difference}d ago`;
};

// ========================================
// GET GUEST LIST SERVICE
// ========================================

export const getGuestListService = async (params: GetGuestListParams) => {
  const { businessId, eventId, eventDateId, type, search, page, limit } =
    params;

  const skip = (page - 1) * limit;

  // ======================================
  // 1. VALIDATE EVENT OWNERSHIP
  // ======================================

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
      eventDurationType: true,
      tripType: true,

      venue: {
        select: {
          venueName: true,
          fullAddress: true,
        },
      },

      tripDetails: {
        select: {
          pickupPoint: true,
          destinationPlace: true,
        },
      },
    },
  });

  if (!event) {
    throw new GuestListError("Event not found or access denied", 404);
  }

  // Validate organizer / host access
  const permissions = await validateGuestListAccess(params);

  // ======================================
  // 2. VALIDATE EVENT DATE
  // ======================================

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
      totalGuestCapacity: true,
    },
  });

  if (!eventDate) {
    throw new GuestListError("Event date not found", 404);
  }

  const baseWhere = { eventId, eventDateId };
  const bookedTicketWhere: { status: { in: EventTicketStatus[] } } = {
    status: {
      in: [
        EventTicketStatus.CONFIRMED,
        EventTicketStatus.CHECKED_IN,
        EventTicketStatus.CHECKED_OUT,
        EventTicketStatus.ATTENDED,
        EventTicketStatus.NO_SHOW,
      ],
    },
  };
  const attendedTicketWhere: Prisma.EventBookingTicketWhereInput = {
    AND: [
      bookedTicketWhere,
      { status: { not: EventTicketStatus.NO_SHOW }, checkedInAt: { not: null } },
    ],
  };
  const noShowTicketWhere = { status: EventTicketStatus.NO_SHOW };

  const bookedWhere: Prisma.EventBookingWhereInput = {
    ...baseWhere,
    paymentStatus: EventBookingPaymentStatus.PAID,
    status: {
      in: [
        EventBookingStatus.CONFIRMED,
        EventBookingStatus.PARTIALLY_CANCELLED,
        EventBookingStatus.COMPLETED,
        EventBookingStatus.ATTENDED,
      ],
    },
    tickets: { some: bookedTicketWhere },
  };
  const checkedInWhere: Prisma.EventBookingWhereInput = {
    AND: [bookedWhere, { tickets: { some: attendedTicketWhere } }],
  };
  const notArrivedWhere: Prisma.EventBookingWhereInput = {
    AND: [
      bookedWhere,
      { tickets: { none: { OR: [attendedTicketWhere, noShowTicketWhere] } } },
    ],
  };
  const cancelledWhere: Prisma.EventBookingWhereInput = {
    ...baseWhere,
    OR: [
      { status: { in: [EventBookingStatus.CANCELLED, EventBookingStatus.REFUNDED] } },
      {
        tickets: {
          some: {},
          every: { status: EventTicketStatus.CANCELLED },
        },
      },
    ],
  };
  const noShowWhere: Prisma.EventBookingWhereInput = {
    AND: [
      bookedWhere,
      { tickets: { some: noShowTicketWhere, none: attendedTicketWhere } },
    ],
  };
  const allWhere: Prisma.EventBookingWhereInput = {
    OR: [bookedWhere, cancelledWhere],
  };

  // ======================================
  // 10. TYPE FILTER
  // ======================================

  let selectedWhere: Prisma.EventBookingWhereInput;

  switch (type) {
    case "checked_in":
      selectedWhere = checkedInWhere;
      break;

    case "not_arrived":
      selectedWhere = notArrivedWhere;
      break;

    case "cancelled":
      selectedWhere = cancelledWhere;
      break;

    case "all":
    default:
      selectedWhere = allWhere;
      break;
  }

  // ======================================
  // 11. SEARCH FILTER
  // ======================================

  const searchWhere: Prisma.EventBookingWhereInput = search
    ? {
        OR: [
          { user: { full_name: { contains: search, mode: "insensitive" } } },
          { bookingNumber: { contains: search, mode: "insensitive" } },
          { tickets: { some: { ticketId: { contains: search, mode: "insensitive" } } } },
        ],
      }
    : {};

  const finalWhere: Prisma.EventBookingWhereInput = {
    AND: [selectedWhere, searchWhere],
  };

  const [
    allCount,
    bookedTicketCount,
    bookedCount,
    checkedInCount,
    notArrivedCount,
    cancelledCount,
    noShowCount,
    filteredCount,
    bookings,
    bookedGuestProfiles,
  ] = await prisma.$transaction(
    [
      prisma.eventBooking.count({ where: allWhere }),
      prisma.eventBookingTicket.count({
        where: {
          ...bookedTicketWhere,
          booking: { ...bookedWhere, refundStatus: { not: "REFUNDED" } },
        },
      }),
      prisma.eventBooking.count({ where: bookedWhere }),
      prisma.eventBooking.count({ where: checkedInWhere }),
      prisma.eventBooking.count({ where: notArrivedWhere }),
      prisma.eventBooking.count({ where: cancelledWhere }),
      prisma.eventBooking.count({ where: noShowWhere }),
      prisma.eventBooking.count({ where: finalWhere }),
      prisma.eventBooking.findMany({
        where: finalWhere,
        skip,
        take: limit,
        orderBy: [{ user: { full_name: "asc" } }, { id: "asc" }],
        select: {
          id: true,
          userId: true,
          bookingNumber: true,
          cancellationReason: true,
          status: true,
          createdAt: true,
          user: {
            select: { full_name: true, birth_date: true, gender: true },
          },
          tickets: {
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: {
              id: true,
              ticketId: true,
              ticketType: true,
              guests: { select: guestSummary },
              status: true,
              checkedInAt: true,
              checkedOutAt: true,
            },
          },
        },
      }),
      prisma.eventBooking.findMany({
        where: bookedWhere,
        select: { user: { select: { gender: true } } },
      }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );

  // ======================================
  // 13. CHECK-IN AVAILABILITY
  // ======================================

  const now = new Date();

  const checkInOpensAt = eventDate.gateOpensAt ?? eventDate.startDateTime;

  const isCheckInOpen =
    event.status === "PUBLISHED" &&
    eventDate.status === "SCHEDULED" &&
    now >= checkInOpensAt &&
    (!eventDate.endDateTime || now < eventDate.endDateTime);

  // ========================================
  // FIRST WELVORS EVENT CHECK
  // ========================================

  const bookedUserIds = [...new Set(bookings.map((booking) => booking.userId))];

  const previousAttendees = bookedUserIds.length
    ? await prisma.eventBooking.findMany({
        where: {
          userId: { in: bookedUserIds },
          eventDateId: { not: eventDateId },
          eventDate: { startDateTime: { lt: eventDate.startDateTime } },
          tickets: { some: attendedTicketWhere },
        },
        select: { userId: true },
        distinct: ["userId"],
      })
    : [];

  const previousAttendeeIds = new Set(
    previousAttendees.map((booking) => booking.userId),
  );

  const genderCounts: GuestGenderCounts = {
    women: 0,
    men: 0,
    other: 0,
    unknown: 0,
  };

  for (const { user } of bookedGuestProfiles) {
    const gender = user.gender?.toLowerCase();

    if (gender === "woman" || gender === "women" || gender === "female") {
      genderCounts.women += 1;
    } else if (gender === "man" || gender === "men" || gender === "male") {
      genderCounts.men += 1;
    } else if (!gender) {
      genderCounts.unknown += 1;
    } else {
      genderCounts.other += 1;
    }
  }
  // ======================================
  // 14. FORMAT GUEST RESPONSE
  // ======================================

  const items: GuestListItem[] = bookings.map((booking) => {
    const activeTickets = booking.tickets.filter((ticket) =>
      bookedTicketWhere.status.in.includes(ticket.status),
    );
    const attendedTicket = activeTickets.find(
      (ticket) => ticket.status !== EventTicketStatus.NO_SHOW && ticket.checkedInAt,
    );
    const noShowTicket = activeTickets.find(
      (ticket) => ticket.status === EventTicketStatus.NO_SHOW,
    );
    const ticket = attendedTicket ?? noShowTicket ?? activeTickets[0] ?? booking.tickets[0];
    const isCancelled =
      booking.status === EventBookingStatus.CANCELLED ||
      booking.status === EventBookingStatus.REFUNDED ||
      (booking.tickets.length > 0 &&
        booking.tickets.every((ticket) => ticket.status === EventTicketStatus.CANCELLED));

    let status: GuestAttendanceStatus = "NOT_ARRIVED";
    if (isCancelled) {
      status = "CANCELLED";
    } else if (attendedTicket) {
      status = "CHECKED_IN";
    } else if (noShowTicket) {
      status = "NO_SHOW";
    }

    const fullName = booking.user.full_name?.trim() || "Booked user";

    return {
      id: booking.id,
      userId: booking.userId,
      bookingId: booking.id,
      ticketGuests: booking.tickets.map(({ ticketId, ticketType, guests }) => ({
        ticketId, ticketType, guests,
      })),
      bookingNumber: booking.bookingNumber,
      cancellationReason: booking.cancellationReason,
      bookingTicketId: ticket?.id ?? null,
      ticketId: ticket?.ticketId ?? null,
      ticketType: ticket?.ticketType ?? null,
      fullName,
      age: booking.user.birth_date ? differenceInYears(now, booking.user.birth_date) : null,
      gender: booking.user.gender,
      initials: getInitials(fullName),
      bookedAt: booking.createdAt,
      bookedLabel: getBookedLabel(booking.createdAt),
      status,
      isFirstWelvorsEvent: !previousAttendeeIds.has(booking.userId),
      attendanceLabel:
        status === "CHECKED_IN"
          ? "Checked in"
          : status === "CANCELLED"
            ? "Cancelled"
            : status === "NO_SHOW"
              ? "No show"
              : "Not yet",
      isPrimaryGuest: true,
      isCheckedIn: status === "CHECKED_IN",
      checkedInAt: attendedTicket?.checkedInAt ?? null,
      checkedOutAt: attendedTicket?.checkedOutAt ?? null,
      // Manual check-in requires a persisted guest ID.
      canCheckIn: false,
    };
  });

  // ======================================
  // 15. CHECK-IN PROGRESS
  // ======================================

  const checkInPercentage =
    bookedCount > 0
      ? Number(((checkedInCount / bookedCount) * 100).toFixed(2))
      : 0;

  // ======================================
  // 16. FINAL RESPONSE
  // ======================================

  return {
    event: {
      id: event.id,
      eventDateId: eventDate.id,
      title: event.title,
      status: event.status,
      eventDateStatus: eventDate.status,

      eventDurationType: event.eventDurationType,
      tripType: event.tripType,

      venueName:
        event.venue?.venueName ?? event.tripDetails?.pickupPoint ?? null,

      venueAddress: event.venue?.fullAddress ?? null,

      startDateTime: eventDate.startDateTime,
      endDateTime: eventDate.endDateTime,
      gateOpensAt: eventDate.gateOpensAt,
      timezone: eventDate.timezone,

      totalGuestCapacity: eventDate.totalGuestCapacity,

      isCheckInOpen,
    },

    counts: {
      all: allCount,
      bookedTickets: bookedTicketCount,
      booked: bookedCount,
      checkedIn: checkedInCount,
      notArrived: notArrivedCount,
      cancelled: cancelledCount,
      noShow: noShowCount,
    },

    permissions: {
      canViewGuestList: permissions.canViewGuestList,

      canCheckInGuests: permissions.canCheckInGuests,
    },

    genderCounts: {
      women: genderCounts.women,
      men: genderCounts.men,
      other: genderCounts.other,
      unknown: genderCounts.unknown,

      label: `${genderCounts.women} · ${genderCounts.men}`,
    },

    checkInProgress: {
      checkedIn: checkedInCount,
      totalBooked: bookedCount,
      percentage: checkInPercentage,
      label: `${checkedInCount} / ${bookedCount} checked in`,
    },

    filters: {
      type,
      search: search ?? null,
    },

    items,

    pagination: {
      page,
      limit,
      total: filteredCount,
      totalPages: Math.ceil(filteredCount / limit),
      hasNextPage: page * limit < filteredCount,
      hasPreviousPage: page > 1,
    },
  };
};
