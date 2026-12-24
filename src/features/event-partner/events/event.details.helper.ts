import { EventVisibility, Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import { eventDetailsInclude } from "./event.repository";

type EventDetails = Prisma.EventGetPayload<{
  include: typeof eventDetailsInclude;
}>;

type TicketType = "MEN" | "WOMEN" | "OTHER" | "COUPLE";

// ======================================================
// VALID PAID BOOKING FILTER
// ======================================================

export const paidBookingWhere = {
  paymentStatus: "PAID",

  status: {
    in: ["CONFIRMED", "PARTIALLY_CANCELLED", "ATTENDED", "COMPLETED"],
  },

  refundStatus: {
    not: "REFUNDED",
  },
} satisfies Prisma.EventBookingWhereInput;

// ======================================================
// VALID BOOKED TICKET FILTER
// ======================================================

export const bookedTicketWhere = {
  status: {
    in: ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "ATTENDED", "NO_SHOW"],
  },
} satisfies Prisma.EventBookingTicketWhereInput;

// ======================================================
// GET HOST DETAILS
// ======================================================

export const getEventHostDetails = async (event: EventDetails) => {
  if (!event.host || !event.hostId) {
    return null;
  }

  const hostId = event.hostId;

  const hostEventWhere: Prisma.EventWhereInput = {
    businessDetailsId: event.businessDetailsId,

    isDeleted: false,

    deletedAt: null,

    OR: [
      {
        hostId,
      },
      {
        hosts: {
          some: {
            hostId,

            status: {
              in: ["ACTIVE", "COMPLETED"],
            },
          },
        },
      },
    ],
  };

  const [totalHostedEvents, completedHostedEvents, upcomingHostedEvents] =
    await Promise.all([
      prisma.event.count({
        where: hostEventWhere,
      }),

      prisma.event.count({
        where: {
          ...hostEventWhere,

          status: "COMPLETED",
        },
      }),

      prisma.event.count({
        where: {
          ...hostEventWhere,

          status: "PUBLISHED",

          dates: {
            some: {
              status: "SCHEDULED",

              startDateTime: {
                gt: new Date(),
              },
            },
          },
        },
      }),
    ]);

  return {
    id: event.host.id,

    fullName: event.host.fullName,

    phoneNumber: event.host.phoneNumber,

    email: event.host.email,

    languages: event.host.languages,

    photoUrl: event.hostPhotoUrl ?? event.host.partner?.profilePhoto ?? null,

    totalHostedEvents,

    completedHostedEvents,

    upcomingHostedEvents,
  };
};

// ======================================================
// GET EVENT DATE BOOKING SUMMARY
// ======================================================
type EventBookingSummaryInput = Pick<
  EventDetails,
  | "id"
  | "status"
  | "priceType"
  | "totalCapacity"
  | "menCapacity"
  | "womenCapacity"
  | "otherCapacity"
  | "coupleCapacity"
  | "menEntryPrice"
  | "womenEntryPrice"
  | "otherEntryPrice"
  | "coupleEntryPrice"
  | "crowdMix"
  | "waitlistEnabled"
> & {
  dates: Pick<
    EventDetails["dates"][number],
    | "id"
    | "status"
    | "startDateTime"
    | "endDateTime"
    | "timezone"
    | "totalGuestCapacity"
    | "isBookingEnabled"
    | "bookingOpensAt"
    | "bookingClosesAt"
  >[];
};
export async function getBookedSeatsByDate(dateIds: string[]) {
  const totals = await getTicketTotalsByDate(dateIds);
  return new Map(Array.from(totals, ([id, row]) => [id, row.seats] as const));
}

type TicketTotals = { eventDateId: string; seats: number; tickets: number; men: number; women: number };

export async function getTicketTotalsByDate(dateIds: string[]) {
  if (!dateIds.length) return new Map<string, TicketTotals>();
  const totals = await prisma.$queryRaw<TicketTotals[]>`
          SELECT b."eventDateId", SUM(t."guestCount")::int AS seats,
                 COUNT(*)::int AS tickets,
                 (COUNT(*) FILTER (WHERE t."ticketType" = 'MEN'))::int AS men,
                 (COUNT(*) FILTER (WHERE t."ticketType" = 'WOMEN'))::int AS women
          FROM "EventBooking" b
          JOIN "EventBookingTicket" t ON t."bookingId" = b.id
          WHERE b."eventDateId" IN (${Prisma.join(dateIds.map(id => Prisma.sql`${id}::uuid`))})
            AND b."paymentStatus"::text = ${paidBookingWhere.paymentStatus}
            AND b.status::text IN (${Prisma.join(paidBookingWhere.status.in)})
            AND b."refundStatus"::text <> ${paidBookingWhere.refundStatus.not}
            AND t.status::text IN (${Prisma.join(bookedTicketWhere.status.in)})
          GROUP BY b."eventDateId"`;
  return new Map(totals.map(row => [row.eventDateId, row]));
}

export function getSeatCapacity(
  event: Omit<EventBookingSummaryInput, "dates" | "status" | "crowdMix" | "waitlistEnabled">,
  eventDate: { totalGuestCapacity: number | null },
  inventories: {
    ticketType: TicketType;
    totalCapacity: number;
    reservedQuantity: number;
    isActive: boolean;
  }[],
) {
  const ticketConfigs: {
    ticketType: TicketType;
    label: string;
    icon: string;
    capacity: number;
    guestsPerTicket: number;
    priceConfigured: boolean;
  }[] = [
    {
      ticketType: "MEN",
      label: "Men",
      icon: "👨",
      capacity: event.menCapacity ?? 0,
      guestsPerTicket: 1,
      priceConfigured: event.menEntryPrice !== null,
    },
    {
      ticketType: "WOMEN",
      label: "Women",
      icon: "👩",
      capacity: event.womenCapacity ?? 0,
      guestsPerTicket: 1,
      priceConfigured: event.womenEntryPrice !== null,
    },
    {
      ticketType: "OTHER",
      label: "Other",
      icon: "👤",
      capacity: event.otherCapacity ?? 0,
      guestsPerTicket: 1,
      priceConfigured: event.otherEntryPrice !== null,
    },
    {
      ticketType: "COUPLE",
      label: "Couples",
      icon: "💑",
      capacity: event.coupleCapacity ?? 0,
      guestsPerTicket: 2,
      priceConfigured: event.coupleEntryPrice !== null,
    },
  ];

  const ticketCapacities = ticketConfigs.map((config) => {
    const inventory = inventories.find(
      (item) => item.ticketType === config.ticketType,
    );

    const capacity = inventory?.totalCapacity ?? config.capacity;

    const matchesPriceType =
      event.priceType === "PER_COUPLE"
        ? config.ticketType === "COUPLE"
        : config.ticketType !== "COUPLE";

    const isAllowed =
      matchesPriceType &&
      capacity > 0 &&
      config.priceConfigured &&
      (inventory?.isActive ?? true);

    return {
      ...config,

      capacity,

      isAllowed,

      reservedTickets: inventory?.reservedQuantity ?? 0,
    };
  });

  const configuredSeatCapacity = ticketCapacities.reduce(
    (sum, item) =>
      sum + (item.isAllowed ? item.capacity * item.guestsPerTicket : 0),
    0,
  );

  const totalCapacity =
    eventDate.totalGuestCapacity ??
    event.totalCapacity ??
    configuredSeatCapacity;

  return { ticketCapacities, totalCapacity };
}

export const getEventDateBookingSummary = async (
  event: EventBookingSummaryInput,
  eventDateId: string,
) => {
  const eventDate = event.dates.find((date) => date.id === eventDateId);

  if (!eventDate) {
    return null;
  }

  const bookingWhere: Prisma.EventBookingWhereInput = {
    ...paidBookingWhere,

    eventId: event.id,

    eventDateId,

    tickets: {
      some: bookedTicketWhere,
    },
  };

  const [
    totalBookings,
    bookedTickets,
    waitlistGroups,
    inventories,
    bookedUsers,
  ] = await Promise.all([
    // Total confirmed booking records

    prisma.eventBooking.count({
      where: bookingWhere,
    }),

    // Actual booked tickets by ticket type

    prisma.eventBookingTicket.groupBy({
      by: ["ticketType"],

      where: {
        ...bookedTicketWhere,

        booking: bookingWhere,
      },

      _count: {
        id: true,
      },

      _sum: {
        guestCount: true,
      },
    }),

    // Active waitlist by ticket type

    prisma.eventWaitlist.groupBy({
      by: ["ticketType"],

      where: {
        eventDateId,

        status: {
          in: ["WAITING", "OFFERED"],
        },
      },

      _count: {
        id: true,
      },

      _sum: {
        quantity: true,
      },
    }),

    // Date-specific ticket capacity

    prisma.eventTicketInventory.findMany({
      where: {
        eventDateId,
      },

      select: {
        ticketType: true,

        totalCapacity: true,

        reservedQuantity: true,

        isActive: true,
      },
    }),

    // Unique users who booked this event date

    prisma.eventBooking.findMany({
      where: bookingWhere,

      distinct: ["userId"],

      select: {
        userId: true,
      },
    }),
  ]);

  // ==========================================
  // STEP 2 - CALCULATE TOTAL BOOKED SEATS  // STEP 2 - CALCULATE TOTAL BOOKED SEATS
  // ==========================================

  const totalBookedTickets = bookedTickets.reduce(
    (sum, item) => sum + item._count.id,
    0,
  );

  const totalBookedSeats = bookedTickets.reduce(
    (sum, item) => sum + (item._sum.guestCount ?? 0),
    0,
  );

  const totalReservedSeats = inventories.reduce(
    (sum, item) =>
      sum + item.reservedQuantity * (item.ticketType === "COUPLE" ? 2 : 1),
    0,
  );

  // ==========================================
  // STEP 3 - CALCULATE CAPACITY BY TICKET TYPE
  // ==========================================

  const { ticketCapacities, totalCapacity } = getSeatCapacity(event, eventDate, inventories);

  const totalRemainingSeats = Math.max(totalCapacity - totalBookedSeats, 0);

  const totalAvailableSeats = Math.max(
    totalCapacity - totalBookedSeats - totalReservedSeats,
    0,
  );

  const now = new Date();

  const isEventCancelled =
    event.status === "CANCELLED" || eventDate.status === "CANCELLED";

  const isBookingOpen =
    event.status === "PUBLISHED" &&
    eventDate.status === "SCHEDULED" &&
    eventDate.isBookingEnabled &&
    eventDate.startDateTime > now &&
    (!eventDate.bookingOpensAt || eventDate.bookingOpensAt <= now) &&
    (!eventDate.bookingClosesAt || eventDate.bookingClosesAt > now);

  // ==========================================
  // STEP 4 - GENDER-WISE AVAILABILITY
  // ==========================================

  const ticketAvailability = ticketCapacities.map((config) => {
    const booked = bookedTickets.find(
      (item) => item.ticketType === config.ticketType,
    );

    const waitlist = waitlistGroups.find(
      (item) => item.ticketType === config.ticketType,
    );

    const bookedTicketCount = booked?._count.id ?? 0;

    const bookedSeatCount = booked?._sum.guestCount ?? 0;

    const remainingTickets = Math.max(config.capacity - bookedTicketCount, 0);

    const availableTickets = config.isAllowed
      ? Math.max(
          Math.min(
            remainingTickets - config.reservedTickets,

            Math.floor(totalAvailableSeats / config.guestsPerTicket),
          ),
          0,
        )
      : 0;

    console.log("available teicket : ", availableTickets);
    const availableSeats = availableTickets * config.guestsPerTicket;

    const waitlistCount = waitlist?._count.id ?? 0;

    const waitlistQuantity = waitlist?._sum.quantity ?? 0;

    const status = !config.isAllowed
      ? "NOT_ALLOWED"
      : isEventCancelled
        ? "CANCELLED"
        : !isBookingOpen
          ? "CLOSED"
          : availableTickets === 0
            ? "FULL"
            : "OPEN";

    console.log("status : ", status);

    return {
      ticketType: config.ticketType,

      label: config.label,

      icon: config.icon,

      isAllowed: config.isAllowed,

      guestsPerTicket: config.guestsPerTicket,

      capacity: config.capacity,

      seatCapacity: config.capacity * config.guestsPerTicket,

      bookedTickets: bookedTicketCount,

      bookedSeats: bookedSeatCount,

      reservedTickets: config.reservedTickets,

      remainingTickets,

      remainingSeats: remainingTickets * config.guestsPerTicket,

      availableTickets,

      availableSeats,

      waitlistCount,

      waitlistQuantity,

      isWaitlistEnabled: event.waitlistEnabled,

      canJoinWaitlist:
        isBookingOpen &&
        config.isAllowed &&
        event.waitlistEnabled &&
        availableTickets === 0,

      status,

      displayLabel: `${bookedTicketCount}/${config.capacity}`,

      availabilityLabel:
        status === "NOT_ALLOWED"
          ? "Not allowed"
          : status === "CANCELLED"
            ? "Event cancelled"
            : status === "CLOSED"
              ? "Booking closed"
              : status === "FULL"
                ? waitlistCount > 0
                  ? `${waitlistCount} on waitlist`
                  : "Full"
                : `${availableSeats} seats left`,
    };
  });

  // ==========================================
  // STEP 5 - RETURN SUMMARY
  // ==========================================

  return {
    eventDateId,

    startDateTime: eventDate.startDateTime,

    endDateTime: eventDate.endDateTime,

    timezone: eventDate.timezone,

    priceType: event.priceType,

    crowdMix: event.crowdMix,

    isBookingOpen,

    totalBookings,

    totalBookedUsers: bookedUsers.length,

    totalBookedTickets,

    totalBookedSeats,

    totalReservedSeats,

    totalCapacity,

    totalRemainingSeats,

    totalAvailableSeats,

    totalWaitlistCount: waitlistGroups.reduce(
      (sum, item) => sum + item._count.id,
      0,
    ),

    occupancyPercentage:
      totalCapacity > 0
        ? Number(((totalBookedSeats / totalCapacity) * 100).toFixed(2))
        : 0,

    allowedTicketTypes: ticketAvailability
      .filter((item) => item.isAllowed)
      .map((item) => item.ticketType),

    ticketAvailability,

    waitlistEnabled: event.waitlistEnabled,

    balanceNote:
      event.crowdMix === "BALANCED" && event.priceType === "PER_PERSON"
        ? "Seats are capped by ticket category to maintain a balanced event."
        : null,
  };
};

// ======================================================
// GET RELATED EVENTS BY CATEGORY
// ======================================================

// ======================================================
// RELATED EVENTS - SAME CATEGORY
// ======================================================

export const getRelatedEvents = async (event: EventDetails) => {
  if (!event.categoryId) {
    return [];
  }

  const events = await prisma.event.findMany({
    where: {
      // Exclude current event
      id: {
        not: event.id,
      },

      // Same event category
      categoryId: event.categoryId,

      // Same organizer
      businessDetailsId: event.businessDetailsId,

      // Exclude deleted events
      isDeleted: false,

      deletedAt: null,
    },

    select: {
      id: true,

      title: true,

      totalCapacity: true,

      status: true,

      // First event photo
      photos: {
        where: {
          photoType: "EVENT",
        },

        orderBy: {
          sortOrder: "asc",
        },

        take: 1,

        select: {
          photoUrl: true,
        },
      },

      // Event dates
      dates: {
        orderBy: {
          startDateTime: "asc",
        },

        select: {
          id: true,

          status: true,

          startDateTime: true,

          endDateTime: true,

          timezone: true,

          totalGuestCapacity: true,
        },
      },
    },

    orderBy: {
      createdAt: "desc",
    },
  });

  // ==========================================
  // FORMAT DATE
  // ==========================================

  const formatDate = (date: Date, timezone: string) => {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: timezone,
    }).format(date);
  };

  // ==========================================
  // FORMAT DAY
  // ==========================================

  const formatDay = (date: Date, timezone: string) => {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      timeZone: timezone,
    }).format(date);
  };

  // ==========================================
  // FORMAT TIME
  // ==========================================

  const formatTime = (date: Date, timezone: string) => {
    return new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: timezone,
    }).format(date);
  };

  // ==========================================
  // RETURN ONLY REQUIRED FIELDS
  // ==========================================

  const now = new Date();

  return events.map((item) => {
    const date =
      item.dates.find(
        (date) => date.status === "SCHEDULED" && date.startDateTime > now,
      ) ??
      item.dates.find(
        (date) =>
          date.status === "SCHEDULED" &&
          date.startDateTime <= now &&
          date.endDateTime !== null &&
          date.endDateTime > now,
      ) ??
      item.dates[item.dates.length - 1] ??
      null;

    const timezone = date?.timezone ?? "Asia/Kolkata";

    return {
      id: item.id,

      eventDateId: date?.id ?? null,

      title: item.title,

      photoUrl: item.photos[0]?.photoUrl ?? null,

      totalCapacity: date?.totalGuestCapacity ?? item.totalCapacity ?? 0,

      status: item.status,

      eventDateStatus: date?.status ?? null,

      startDateTime: date?.startDateTime ?? null,

      endDateTime: date?.endDateTime ?? null,

      date: date ? formatDate(date.startDateTime, timezone) : null,

      day: date ? formatDay(date.startDateTime, timezone) : null,

      startTime: date ? formatTime(date.startDateTime, timezone) : null,

      endTime: date?.endDateTime
        ? formatTime(date.endDateTime, timezone)
        : null,
    };
  });
};

// ======================================================
// COMMON EVENT DETAILS RESPONSE
// ======================================================

// ======================================================
// COMMON EVENT DETAILS RESPONSE
// ======================================================

// ======================================================
// COMMON EVENT DETAILS RESPONSE
// ======================================================

export const enrichEventDetails = async (
  event: EventDetails,
  reactivationId?: string,
) => {
  const now = new Date();

  // ==========================================
  // STEP 1 - FILTER EVENT DATES
  // ==========================================

  const relevantDates = event.dates
    .filter((date) =>
      reactivationId ? date.reactivationId === reactivationId : true,
    )
    .sort((a, b) => a.startDateTime.getTime() - b.startDateTime.getTime());

  // ==========================================
  // STEP 2 - SELECT EVENT DATE
  // ==========================================

  const selectedDate =
    relevantDates.find(
      (date) =>
        date.status === "SCHEDULED" &&
        date.startDateTime <= now &&
        date.endDateTime !== null &&
        date.endDateTime > now,
    ) ??
    relevantDates.find(
      (date) => date.status === "SCHEDULED" && date.startDateTime > now,
    ) ??
    relevantDates[relevantDates.length - 1] ??
    null;

  // ==========================================
  // STEP 3 - FETCH ADDITIONAL DETAILS
  // ==========================================

  const [host, bookingSummary, whosJoining, relatedEvents, ratingAndReviews] =
    await Promise.all([
      // Host details
      getEventHostDetails(event),

      // Booking and seat availability
      selectedDate
        ? getEventDateBookingSummary(event, selectedDate.id)
        : Promise.resolve(null),

      // Booked user profiles
      selectedDate
        ? getWhosJoining(event.id, selectedDate.id)
        : Promise.resolve({
            totalBookedUsers: 0,
            users: [],
          }),

      // Same category events
      getRelatedEvents(event),

      // Rating and reviews - NEW
      getEventRatingAndReviews(event.id, reactivationId),
    ]);

  // ==========================================
  // STEP 4 - FINAL RESPONSE
  // ==========================================

  return {
    // All original event details
    ...event,

    host,

    selectedEventDateId: selectedDate?.id ?? null,

    bookingSummary,

    whosJoining,

    // NEW
    ratingAndReviews,

    relatedEventsCount: relatedEvents.length,

    relatedEvents,
  };
};

// ======================================================
// WHO'S JOINING - BOOKED USER PROFILES
// ======================================================

export const getWhosJoining = async (
  eventId: string,
  eventDateId: string,
  { includeTicketCounts = false } = {},
) => {
  const now = new Date();

  const bookings = await prisma.eventBooking.findMany({
    where: {
      eventId,
      eventDateId,

      ...paidBookingWhere,

      tickets: {
        some: bookedTicketWhere,
      },
    },

    distinct: includeTicketCounts ? undefined : ["userId"],

    orderBy: [
      {
        createdAt: "asc",
      },
      {
        id: "asc",
      },
    ],

    select: {
      userId: true,

      tickets: includeTicketCounts && {
        where: bookedTicketWhere,
        select: { ticketType: true },
      },

      user: {
        select: {
          id: true,

          full_name: true,

          // First profile image
          photos: {
            where: {
              media_type: "IMAGE",
            },

            orderBy: [
              {
                order: "asc",
              },
              {
                created_at: "asc",
              },
            ],

            take: 1,

            select: {
              media_url: true,
            },
          },

          // Government ID verification only
          verifications: {
            where: {
              type: "GOVERNMENT_ID",

              status: "VERIFIED",

              OR: [
                {
                  expiresAt: null,
                },
                {
                  expiresAt: {
                    gt: now,
                  },
                },
              ],
            },

            take: 1,

            select: {
              id: true,
            },
          },
        },
      },
    },
  });

  const usersById = new Map<
    string,
    {
      userId: string;
      fullName: (typeof bookings)[number]["user"]["full_name"];
      photoUrl: string | null;
      isGovernmentIdVerified: boolean;
      ticketCounts?: Record<TicketType, number>;
    }
  >();

  for (const booking of bookings) {
    let user = usersById.get(booking.userId);
    if (!user) {
      user = {
        userId: booking.user.id,
        fullName: booking.user.full_name,
        photoUrl: booking.user.photos[0]?.media_url ?? null,
        isGovernmentIdVerified: booking.user.verifications.length > 0,
        ...(includeTicketCounts && {
          ticketCounts: { MEN: 0, WOMEN: 0, OTHER: 0, COUPLE: 0 },
        }),
      };
      usersById.set(booking.userId, user);
    }

    if (user.ticketCounts) {
      for (const ticket of booking.tickets) {
        user.ticketCounts[ticket.ticketType]++;
      }
    }
  }

  const users = [...usersById.values()];

  return {
    totalBookedUsers: users.length,

    users,
  };
};

// ======================================================
// GET EVENT RATING AND REVIEWS
// ======================================================

export const getEventRatingAndReviews = async (
  eventId: string,
  reactivationId?: string,
) => {
  // ==========================================
  // STEP 1 - REVIEW FILTER
  // ==========================================

  const where: Prisma.EventReviewWhereInput = {
    eventId,

    status: "PUBLISHED",

    ...(reactivationId
      ? {
          eventDate: {
            reactivationId,
          },
        }
      : {}),
  };

  // ==========================================
  // STEP 2 - FETCH RATINGS AND REVIEWS
  // ==========================================

  const [ratingSummary, reviews] = await prisma.$transaction([
    prisma.eventReview.aggregate({
      where,

      _avg: {
        rating: true,
      },

      _count: {
        id: true,
      },
    }),

    prisma.eventReview.findMany({
      where,

      orderBy: {
        createdAt: "desc",
      },

      select: {
        id: true,

        userId: true,

        rating: true,

        title: true,

        review: true,

        photos: true,

        user: {
          select: {
            id: true,

            full_name: true,

            // First profile image
            photos: {
              where: {
                media_type: "IMAGE",
              },

              orderBy: [
                {
                  order: "asc",
                },
                {
                  created_at: "asc",
                },
              ],

              take: 1,

              select: {
                media_url: true,
              },
            },
          },
        },
      },
    }),
  ]);

  // ==========================================
  // STEP 3 - FORMAT RESPONSE
  // ==========================================

  return {
    averageRating: Number((ratingSummary._avg.rating ?? 0).toFixed(1)),

    totalReviews: ratingSummary._count.id,

    reviews: reviews.map((item) => ({
      id: item.id,

      userId: item.userId,

      user: {
        id: item.user.id,

        fullName: item.user.full_name,

        photoUrl: item.user.photos[0]?.media_url ?? null,
      },

      rating: item.rating,

      title: item.title,

      review: item.review,

      photos: item.photos,
    })),
  };
};

// ======================================================
// PUBLIC HOST DETAILS FOR USER EVENT API
// ======================================================

export const getPublicEventHostDetails = async (event: {
  hostId: string | null;
  businessDetailsId: string | null;
  hostPhotoUrl: string | null;
}) => {
  if (!event.hostId || !event.businessDetailsId) {
    return null;
  }

  const host = await prisma.host.findFirst({
    where: {
      id: event.hostId,

      businessId: event.businessDetailsId,
    },

    select: {
      id: true,

      fullName: true,

      languages: true,

      partner: {
        select: {
          profilePhoto: true,
        },
      },
    },
  });

  if (!host) {
    return null;
  }

  const hostEventWhere: Prisma.EventWhereInput = {
    businessDetailsId: event.businessDetailsId,

    isDeleted: false,

    deletedAt: null,

    OR: [
      {
        hostId: host.id,
      },
      {
        hosts: {
          some: {
            hostId: host.id,

            status: {
              in: ["ACTIVE", "COMPLETED"],
            },
          },
        },
      },
    ],
  };

  const [totalHostedEvents, completedHostedEvents, upcomingHostedEvents] =
    await Promise.all([
      prisma.event.count({
        where: {
          ...hostEventWhere,

          publishedAt: {
            not: null,
          },
        },
      }),

      prisma.event.count({
        where: {
          ...hostEventWhere,

          status: "COMPLETED",
        },
      }),

      prisma.event.count({
        where: {
          ...hostEventWhere,

          status: "PUBLISHED",

          dates: {
            some: {
              status: "SCHEDULED",

              startDateTime: {
                gt: new Date(),
              },
            },
          },
        },
      }),
    ]);

  return {
    id: host.id,

    fullName: host.fullName,

    languages: host.languages,

    photoUrl: event.hostPhotoUrl ?? host.partner?.profilePhoto ?? null,

    totalHostedEvents,

    completedHostedEvents,

    upcomingHostedEvents,
  };
};

// ======================================================
// PUBLIC RELATED EVENTS - SAME CATEGORY
// ======================================================

export const getPublicRelatedEvents = async (
  eventId: string,
  categoryId: string | null,
  allowedVisibilities: EventVisibility[],
) => {
  if (!categoryId) {
    return [];
  }

  const now = new Date();

  const availableDateWhere: Prisma.EventDateWhereInput = {
    status: "SCHEDULED",

    startDateTime: {
      gt: now,
    },

    OR: [
      {
        reactivationId: null,
      },
      {
        reactivation: {
          is: {
            status: "PUBLISHED",
          },
        },
      },
    ],
  };

  const events = await prisma.event.findMany({
    where: {
      id: {
        not: eventId,
      },

      categoryId,

      isDeleted: false,

      deletedAt: null,

      status: "PUBLISHED",

      visibility: {
        in: allowedVisibilities,
      },

      dates: {
        some: availableDateWhere,
      },
    },

    select: {
      id: true,

      title: true,

      totalCapacity: true,

      status: true,

      photos: {
        where: {
          photoType: "EVENT",
        },

        orderBy: {
          sortOrder: "asc",
        },

        take: 1,

        select: {
          photoUrl: true,
        },
      },

      dates: {
        where: availableDateWhere,

        orderBy: {
          startDateTime: "asc",
        },

        take: 1,

        select: {
          id: true,

          status: true,

          startDateTime: true,

          endDateTime: true,

          timezone: true,

          totalGuestCapacity: true,
        },
      },
    },

    orderBy: {
      publishedAt: "desc",
    },
  });

  const formatDate = (date: Date, timezone: string) =>
    new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: timezone,
    }).format(date);

  const formatDay = (date: Date, timezone: string) =>
    new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      timeZone: timezone,
    }).format(date);

  const formatTime = (date: Date, timezone: string) =>
    new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: timezone,
    }).format(date);

  return events.map((item) => {
    const date = item.dates[0];

    const timezone = date?.timezone ?? "Asia/Kolkata";

    return {
      id: item.id,

      eventDateId: date?.id ?? null,

      title: item.title,

      photoUrl: item.photos[0]?.photoUrl ?? null,

      totalCapacity: date?.totalGuestCapacity ?? item.totalCapacity ?? 0,

      status: item.status,

      eventDateStatus: date?.status ?? null,

      startDateTime: date?.startDateTime ?? null,

      endDateTime: date?.endDateTime ?? null,

      date: date ? formatDate(date.startDateTime, timezone) : null,

      day: date ? formatDay(date.startDateTime, timezone) : null,

      startTime: date ? formatTime(date.startDateTime, timezone) : null,

      endTime: date?.endDateTime
        ? formatTime(date.endDateTime, timezone)
        : null,
    };
  });
};

// ======================================================
// GET EVENT LIKES SUMMARY
// ======================================================

export const getEventLikesSummary = async (eventId: string) => {
  const likes = await prisma.eventLike.findMany({
    where: {
      eventId,
    },

    orderBy: {
      createdAt: "desc",
    },

    select: {
      id: true,

      userId: true,

      createdAt: true,

      user: {
        select: {
          id: true,

          full_name: true,

          photos: {
            where: {
              media_type: "IMAGE",
            },

            orderBy: [
              {
                order: "asc",
              },
              {
                created_at: "asc",
              },
            ],

            take: 1,

            select: {
              media_url: true,
            },
          },
        },
      },
    },
  });

  return {
    totalLikes: likes.length,

    users: likes.map((like) => ({
      likeId: like.id,

      userId: like.userId,

      fullName: like.user.full_name,

      photoUrl: like.user.photos[0]?.media_url ?? null,

      likedAt: like.createdAt,
    })),
  };
};
