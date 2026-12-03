import {
  Prisma,
  HostStatus,
  EventStatus,
  EventHostStatus,
  EventDateStatus,
  EventBookingStatus,
  EventBookingPaymentStatus,
  EventTicketStatus,
  EventDurationType,
} from "@prisma/client";

import {
  HostSummaryAuth,
  HostSummaryQuery,
  HostSummaryResponse,
  HostBoardingSummary,
  HostSummaryEvent,
} from "./hostSummary.types";
import { prisma } from "../../../../prisma/prismaClient";

// =====================================================
// API ERROR
// =====================================================

export class HostSummaryError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "HostSummaryError";
  }
}

// =====================================================
// CONSTANTS
// =====================================================

const DEFAULT_TIMEZONE = "Asia/Kolkata";

// =====================================================
// GET LOCAL CALENDAR DAY
// =====================================================

const getLocalDayNumber = (date: Date, timezone: string): number => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = Number(parts.find((part) => part.type === "year")?.value);

  const month = Number(parts.find((part) => part.type === "month")?.value);

  const day = Number(parts.find((part) => part.type === "day")?.value);

  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
};

// =====================================================
// GET GREETING
// =====================================================

const getGreeting = (now: Date, timezone: string): string => {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );

  if (hour < 12) {
    return "Good morning";
  }

  if (hour < 17) {
    return "Good afternoon";
  }

  return "Good evening";
};

// =====================================================
// GET INITIALS
// =====================================================

const getInitials = (fullName: string): string => {
  return (
    fullName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((name) => name.charAt(0).toUpperCase())
      .join("") || "H"
  );
};

// =====================================================
// FORMAT BOARDING TIME
// =====================================================

const formatTime = (date: Date | null, timezone: string): string | null => {
  if (!date) {
    return null;
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
};

// =====================================================
// GET BOARDING SUMMARY
// =====================================================

const getBookedGuestWhere = (
  eventScope: Pick<Prisma.EventBookingWhereInput, "eventDateId" | "eventDate">,
): Prisma.EventBookingGuestWhereInput => ({
    bookingTicket: {
      status: {
        in: [
          EventTicketStatus.CONFIRMED,
          EventTicketStatus.CHECKED_IN,
          EventTicketStatus.CHECKED_OUT,
          EventTicketStatus.ATTENDED,
          EventTicketStatus.NO_SHOW,
        ],
      },

      booking: {
        ...eventScope,

        paymentStatus: EventBookingPaymentStatus.PAID,

        status: {
          in: [
            EventBookingStatus.CONFIRMED,
            EventBookingStatus.PARTIALLY_CANCELLED,
            EventBookingStatus.ATTENDED,
            EventBookingStatus.COMPLETED,
          ],
        },
      },
    },
});

const getBoardingSummary = async (
  eventDateId: string,
): Promise<HostBoardingSummary> => {
  const guestWhere = getBookedGuestWhere({ eventDateId });

  // =====================================================
  // STEP 2 - TOTAL GUESTS AND BOARDED GUESTS
  // =====================================================

  const [totalGuests, boardedGroups] = await prisma.$transaction(
    [
      prisma.eventBookingGuest.count({
        where: guestWhere,
      }),

      prisma.eventBookingGuest.groupBy({
        by: ["gender"],

        where: {
          ...guestWhere,

          checkedInAt: {
            not: null,
          },
        },

        // FIX: REQUIRED ORDER BY
        orderBy: {
          gender: "asc",
        },

        _count: {
          _all: true,
        },
      }),
    ],
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );

  // =====================================================
  // STEP 3 - INITIALIZE COUNTS
  // =====================================================

  let boardedGuests = 0;
  let women = 0;
  let men = 0;
  let others = 0;

  // =====================================================
  // STEP 4 - CALCULATE GENDER-WISE BOARDING
  // =====================================================

  for (const group of boardedGroups) {
    const gender = group.gender?.trim().toUpperCase();

    // FIX: SAFE PRISMA COUNT
    const count =
      typeof group._count === "object" && group._count !== null
        ? (group._count._all ?? 0)
        : 0;

    boardedGuests += count;

    if (gender === "WOMAN" || gender === "WOMEN" || gender === "FEMALE") {
      women += count;
    } else if (gender === "MAN" || gender === "MEN" || gender === "MALE") {
      men += count;
    } else {
      others += count;
    }
  }

  // =====================================================
  // STEP 5 - CALCULATE MISSING GUESTS
  // =====================================================

  const missing = Math.max(totalGuests - boardedGuests, 0);

  // =====================================================
  // STEP 6 - CALCULATE BOARDING PROGRESS
  // =====================================================

  const progressPercentage =
    totalGuests > 0
      ? Math.min(Math.round((boardedGuests / totalGuests) * 100), 100)
      : 0;

  // =====================================================
  // STEP 7 - RETURN BOARDING SUMMARY
  // =====================================================

  return {
    totalGuests,
    boardedGuests,
    women,
    men,
    others,
    missing,
    progressPercentage,
  };
};

// =====================================================
// HOST SUMMARY SERVICE
// =====================================================

export const getHostSummaryService = async (
  auth: HostSummaryAuth,
  query: HostSummaryQuery,
): Promise<HostSummaryResponse> => {
  const now = new Date();

  // =====================================================
  // STEP 1 - GET LOGGED-IN HOST
  // =====================================================

  const host = await prisma.host.findFirst({
    where: {
      businessId: auth.businessId,

      OR: [
        {
          id: auth.id,
        },
        {
          partnerId: auth.id,
        },
      ],

      status: HostStatus.ACTIVE,

      onboardingCompleted: true,
    },

    select: {
      id: true,
      fullName: true,
      photoUrl: true,
      businessId: true,

      canViewGuestList: true,
      canCheckInGuests: true,
      canUpdateRunSheetProgress: true,
      canViewRoomList: true,
      canReportIncidentSOS: true,
      canMessageGuests: true,

      business: {
        select: {
          id: true,
          brandName: true,
          tradeName: true,
          legalName: true,
          logoUrl: true,
        },
      },
    },
  });

  if (!host) {
    throw new HostSummaryError("Active host profile not found", 403);
  }

  // =====================================================
  // STEP 2 - HOST EVENT ASSIGNMENT CONDITION
  // =====================================================

  const hostEventScope = {
    businessDetailsId: host.businessId,

    isDeleted: false,
    deletedAt: null,
  } satisfies Prisma.EventWhereInput;

  const assignedEventWhere: Prisma.EventWhereInput = {
    ...hostEventScope,
    status: EventStatus.PUBLISHED,

    OR: [
      // Primary host
      {
        hostId: host.id,
      },

      // Assigned co-host
      {
        hosts: {
          some: {
            hostId: host.id,
            status: EventHostStatus.ACTIVE,
          },
        },
      },
    ],
  };

  // =====================================================
  // STEP 3 - COUNT ACTIVE ASSIGNED EVENTS
  // =====================================================

  const assignedEventsCount = await prisma.event.count({
    where: {
      ...assignedEventWhere,

      dates: {
        some: {
          status: EventDateStatus.SCHEDULED,

          OR: [
            {
              endDateTime: {
                gte: now,
              },
            },
            {
              endDateTime: null,
              startDateTime: {
                gte: now,
              },
            },
          ],
        },
      },
    },
  });

  // =====================================================
  // STEP 4 - GET ASSIGNED EVENT DATES
  // =====================================================

  // Include recent dates to support events with
  // no endDateTime that started earlier today.

  const recentDate = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  const eventDates = await prisma.eventDate.findMany({
    where: {
      ...(query.eventDateId
        ? {
            id: query.eventDateId,
          }
        : {
            OR: [
              {
                endDateTime: {
                  gte: recentDate,
                },
              },
              {
                startDateTime: {
                  gte: recentDate,
                },
              },
            ],
          }),

      status: EventDateStatus.SCHEDULED,

      event: {
        is: assignedEventWhere,
      },
    },

    select: {
      id: true,
      eventId: true,

      startDateTime: true,
      endDateTime: true,
      gateOpensAt: true,
      timezone: true,

      event: {
        select: {
          id: true,
          title: true,
          hostId: true,
          eventDurationType: true,
          tripType: true,

          venue: {
            select: {
              venueName: true,
              fullAddress: true,
              exactMeetingPoint: true,
              latitude: true,
              longitude: true,
              googleMapsLink: true,
            },
          },

          tripDetails: {
            select: {
              totalDays: true,

              pickupCity: true,
              pickupPoint: true,
              exactPickupSpot: true,

              pickupLatitude: true,
              pickupLongitude: true,
              pickupMapsLink: true,
            },
          },
        },
      },
    },

    orderBy: [
      {
        startDateTime: "asc",
      },
      {
        id: "asc",
      },
    ],
  });

  // =====================================================
  // STEP 5 - SELECT TODAY'S OR THE NEXT UPCOMING EVENT
  // =====================================================

  const isEventToday = (item: (typeof eventDates)[number]): boolean => {
    const timezone = item.timezone || DEFAULT_TIMEZONE;

    const today = getLocalDayNumber(now, timezone);

    const startDay = getLocalDayNumber(item.startDateTime, timezone);

    const endDay = getLocalDayNumber(
      item.endDateTime ?? item.startDateTime,
      timezone,
    );

    return today >= startDay && today <= endDay;
  };

  const todaysEvents = eventDates.filter(isEventToday);

  // Give priority to an event currently in progress.

  const ongoingEvent = todaysEvents.find((item) => {
    return (
      item.startDateTime <= now &&
      (item.endDateTime === null || item.endDateTime >= now)
    );
  });

  // Otherwise select the next event today.

  const upcomingTodayEvent = todaysEvents.find(
    (item) => item.startDateTime > now,
  );

  const selectedDate = query.eventDateId
    ? (eventDates[0] ?? null)
    : (ongoingEvent ??
      upcomingTodayEvent ??
      todaysEvents[todaysEvents.length - 1] ??
      eventDates.find((item) => item.startDateTime > now) ??
      null);

  if (query.eventDateId && !selectedDate) {
    throw new HostSummaryError(
      "Event date not found or not assigned to this host",
      404,
    );
  }

  const completedEventWhere: Prisma.EventDateWhereInput = {
    status: EventDateStatus.COMPLETED,
    event: {
      ...hostEventScope,
      OR: [
        { hostId: host.id },
        {
          hosts: {
            some: {
              hostId: host.id,
              status: { in: [EventHostStatus.ACTIVE, EventHostStatus.COMPLETED] },
              removedAt: null,
            },
          },
        },
      ],
    },
  };
  const canViewBoarding = host.canViewGuestList || host.canCheckInGuests;
  const bookedGuestWhere = getBookedGuestWhere({ eventDate: completedEventWhere });
  // Use the dashboard's India calendar month, which has a fixed UTC offset.
  const indiaOffsetMs = 330 * 60 * 1000;
  const localNow = new Date(now.getTime() + indiaOffsetMs);
  const year = localNow.getUTCFullYear();
  const month = localNow.getUTCMonth();
  const thisMonth = {
    gte: new Date(Date.UTC(year, month, 1) - indiaOffsetMs),
    lt: new Date(Date.UTC(year, month + 1, 1) - indiaOffsetMs),
  };
  const [eventsHosted, lastHostedDate, guestsCheckedIn, totalGuestsBooked, completedEventDates, upcomingEventDates, eventsHostedThisMonth] = await Promise.all([
    prisma.event.count({ where: { dates: { some: completedEventWhere } } }),
    prisma.eventDate.findFirst({
      where: completedEventWhere,
      orderBy: [{ startDateTime: "desc" }, { id: "desc" }],
      select: {
        id: true,
        eventId: true,
        startDateTime: true,
        timezone: true,
        event: { select: { title: true } },
      },
    }),
    canViewBoarding
      ? prisma.eventBookingGuest.count({
          where: {
            ...bookedGuestWhere,
            checkedInAt: { not: null },
          },
        })
      : null,
    canViewBoarding ? prisma.eventBookingGuest.count({ where: bookedGuestWhere }) : null,
    prisma.eventDate.count({ where: completedEventWhere }),
    prisma.eventDate.count({
      where: {
        status: EventDateStatus.SCHEDULED,
        startDateTime: { gt: now },
        event: assignedEventWhere,
      },
    }),
    prisma.event.count({
      where: {
        dates: {
          some: {
            ...completedEventWhere,
            OR: [
              { completedAt: thisMonth },
              { completedAt: null, startDateTime: thisMonth },
            ],
          },
        },
      },
    }),
  ]);

  // =====================================================
  // STEP 6 - HOST PROFILE DETAILS
  // =====================================================

  const timezone = selectedDate?.timezone || DEFAULT_TIMEZONE;

  const firstName = host.fullName.trim().split(/\s+/)[0] || "Host";

  const isPrimaryHost = selectedDate?.event.hostId === host.id;

  const role = selectedDate
    ? isPrimaryHost
      ? "PRIMARY_HOST"
      : "CO_HOST"
    : "HOST";

  const roleLabel =
    role === "PRIMARY_HOST"
      ? "Primary host"
      : role === "CO_HOST"
        ? "Co-host"
        : "Host";

  const businessName =
    host.business.brandName ||
    host.business.tradeName ||
    host.business.legalName ||
    "Organizer";

  // =====================================================
  // STEP 7 - PREPARE TODAY EVENT
  // =====================================================

  let todayEvent: HostSummaryEvent | null = null;

  if (selectedDate) {
    const event = selectedDate.event;

    const isMultiDay = event.eventDurationType === EventDurationType.MULTI_DAY;

    const startDay = getLocalDayNumber(selectedDate.startDateTime, timezone);

    const endDay = getLocalDayNumber(
      selectedDate.endDateTime ?? selectedDate.startDateTime,
      timezone,
    );

    const today = getLocalDayNumber(now, timezone);

    const totalDays = isMultiDay
      ? Math.max(event.tripDetails?.totalDays ?? endDay - startDay + 1, 1)
      : 1;

    const currentDay = Math.min(Math.max(today - startDay + 1, 1), totalDays);

    const isToday = isEventToday(selectedDate);

    // =====================================================
    // STEP 8 - BOARDING TIME
    // =====================================================

    const boardingDateTime = selectedDate.gateOpensAt;

    const boardingTime = formatTime(boardingDateTime, timezone);

    // =====================================================
    // STEP 9 - LOCATION DETAILS
    // =====================================================

    const pickupPoint = isMultiDay
      ? (event.tripDetails?.pickupPoint ?? null)
      : (event.venue?.venueName ?? null);

    const exactPickupSpot = isMultiDay
      ? (event.tripDetails?.exactPickupSpot ?? null)
      : (event.venue?.exactMeetingPoint ?? null);

    const displayAddress =
      [pickupPoint, exactPickupSpot].filter(Boolean).join(" · ") ||
      (isMultiDay ? event.tripDetails?.pickupCity : event.venue?.fullAddress) ||
      null;

    // =====================================================
    // STEP 10 - BOARDING STATISTICS
    // =====================================================

    const boarding = canViewBoarding
      ? await getBoardingSummary(selectedDate.id)
      : null;

    // =====================================================
    // STEP 11 - STATUS LABEL
    // =====================================================

    const dateLabel = isToday
      ? "TODAY"
      : new Intl.DateTimeFormat("en-GB", {
          timeZone: timezone,
          day: "numeric",
          month: "short",
        })
          .format(selectedDate.startDateTime)
          .toUpperCase();

    const statusLabel = [
      dateLabel,

      isMultiDay ? `DAY ${currentDay} OF ${totalDays}` : null,

      boardingTime
        ? `${isMultiDay ? "BOARDING" : "GATES OPEN"} ${boardingTime}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");

    // =====================================================
    // STEP 12 - EVENT RESPONSE
    // =====================================================

    todayEvent = {
      eventId: event.id,
      eventDateId: selectedDate.id,

      title: event.title,
      eventDurationType: event.eventDurationType,
      tripType: event.tripType,

      startDateTime: selectedDate.startDateTime,
      endDateTime: selectedDate.endDateTime,

      timezone,

      isToday,
      currentDay,
      totalDays,

      hostRole: isPrimaryHost ? "PRIMARY_HOST" : "CO_HOST",

      boardingTime,
      boardingDateTime,

      location: {
        pickupCity: isMultiDay ? (event.tripDetails?.pickupCity ?? null) : null,

        pickupPoint,
        exactPickupSpot,
        displayAddress,

        latitude: isMultiDay
          ? (event.tripDetails?.pickupLatitude ?? null)
          : (event.venue?.latitude ?? null),

        longitude: isMultiDay
          ? (event.tripDetails?.pickupLongitude ?? null)
          : (event.venue?.longitude ?? null),

        googleMapsLink: isMultiDay
          ? (event.tripDetails?.pickupMapsLink ?? null)
          : (event.venue?.googleMapsLink ?? null),
      },

      statusLabel,

      boarding,
    };
  }

  // =====================================================
  // STEP 13 - FINAL RESPONSE
  // =====================================================

  return {
    host: {
      id: host.id,
      fullName: host.fullName,
      firstName,

      initials: getInitials(host.fullName),

      photoUrl: host.photoUrl,

      greeting: `${getGreeting(now, timezone)}, ${firstName} 👋`,

      role,
      roleLabel,
    },

    business: {
      id: host.business.id,

      name: businessName,

      logoUrl: host.business.logoUrl,

      assignedEventsCount,

      description: `Hosting for ${businessName}`,
    },

    todayEvent,

    stats: {
      eventsHosted,
      guestsCheckedIn,
      completedEventDates,
      upcomingEventDates,
      totalGuestsBooked,
      checkInRate: totalGuestsBooked && guestsCheckedIn !== null
        ? Math.round((guestsCheckedIn / totalGuestsBooked) * 100)
        : null,
      eventsHostedThisMonth,
      lastHostedEvent: lastHostedDate
        ? {
            eventId: lastHostedDate.eventId,
            eventDateId: lastHostedDate.id,
            title: lastHostedDate.event.title,
            startDateTime: lastHostedDate.startDateTime,
            timezone: lastHostedDate.timezone,
          }
        : null,
    },

    permissions: {
      canViewGuestList: host.canViewGuestList,

      canCheckInGuests: host.canCheckInGuests,

      canUpdateRunSheetProgress: host.canUpdateRunSheetProgress,

      canViewRoomList: host.canViewRoomList,

      canReportIncidentSOS: host.canReportIncidentSOS,

      canMessageGuests: host.canMessageGuests,
    },
  };
};
