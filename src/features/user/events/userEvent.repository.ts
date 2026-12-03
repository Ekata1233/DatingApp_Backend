import {
  Prisma,
  EventVisibility,
  PackageType,
  EventDateStatus,
  EventStatus,
  EventPhotoType,
  EventDurationType,
} from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import {
  UserEventMembership,
  UserMembershipType,
} from "./userEvent.types";
import { getWeekendEndDate } from "./userEvent.utils";
import { UserEventListType } from "./userEvent.validation";

// ======================================================
// GET USER ACTIVE MEMBERSHIP
// ======================================================

export const getUserEventMembership = async (
  userId: string,
  now: Date
): Promise<UserEventMembership> => {
  const activePackages = await prisma.userPackage.findMany({
    where: {
      user_id: userId,

      status: "ACTIVE",

      startDate: {
        lte: now,
      },

      OR: [
        {
          endDate: null,
        },
        {
          endDate: {
            gt: now,
          },
        },
      ],
    },

    select: {
      package: {
        select: {
          name: true,
        },
      },
    },
  });

  // Handle multiple active packages safely
  const packageNames = activePackages.map(
    (item) => item.package.name
  );

  let packageType: UserMembershipType = "FREE";

  if (packageNames.includes(PackageType.VIP_ELITE)) {
    packageType = PackageType.VIP_ELITE;

  } else if (packageNames.includes(PackageType.VIP)) {
    packageType = PackageType.VIP;

  } else if (packageNames.includes(PackageType.PREMIUM)) {
    packageType = PackageType.PREMIUM;
  }

  // Determine event visibility
  const visibility =
    packageType === PackageType.VIP ||
    packageType === PackageType.VIP_ELITE
      ? EventVisibility.VIP_AND_VIP_ELITE
      : EventVisibility.FREE_AND_PREMIUM;

  return {
    packageType,
    visibility,
  };
};

// ======================================================
// EVENT CARD SELECT
// ======================================================

export const getUserEventCardSelect = (
  now: Date
) => ({
  id: true,

  title: true,

  eventDurationType: true,

  tripType: true,

  visibility: true,

  // CATEGORY
  category: {
    select: {
      id: true,
      label: true,
      value: true,
      icon: true,
    },
  },

  // EVENT COVER PHOTO
  photos: {
    where: {
      photoType: "EVENT",
    },

    select: {
      photoUrl: true,
      sortOrder: true,
    },

    orderBy: {
      sortOrder: "asc",
    },

    take: 1,
  },

  // UPCOMING EVENT DATES
  dates: {
    where: {
      status: "SCHEDULED",

      startDateTime: {
        gt: now,
      },
    },

    select: {
      id: true,
      startDateTime: true,
      endDateTime: true,
      timezone: true,
      isPrimary: true,
      isMoreDate: true,
    },

    orderBy: {
      startDateTime: "asc",
    },
  },

  // SINGLE DAY VENUE
 venue: {
  select: {
    venueName: true,
    fullAddress: true,
    distanceFromCity: true,
    landmark: true,
  },
},

  // PRICING TYPE
  priceType: true,

  // CAPACITY
  totalCapacity: true,
  menCapacity: true,
  womenCapacity: true,
  otherCapacity: true,
  coupleCapacity: true,

  // ENTRY PRICES
  menEntryPrice: true,
  womenEntryPrice: true,
  otherEntryPrice: true,
  coupleEntryPrice: true,

  // DISCOUNT PERCENTAGES
  menDiscountPercentage: true,
  womenDiscountPercentage: true,
  otherDiscountPercentage: true,
  coupleDiscountPercentage: true,

  // DISCOUNTED PRICES
  menDiscountedPrice: true,
  womenDiscountedPrice: true,
  otherDiscountedPrice: true,
  coupleDiscountedPrice: true,

  // AGE AND GROUP
  minAge: true,
  maxAge: true,
  groupSize: true,

  // MULTI DAY TRIP
  tripDetails: {
    select: {
      totalDays: true,

      journeyThere: true,
      journeyBack: true,

      pickupCity: true,
      pickupPoint: true,
      exactPickupSpot: true,

      destinationPlace: true,
      destinationArea: true,

      // TRIP DAYS
      days: {
        select: {
          dayNumber: true,

          stay: {
            select: {
              amenities: true,
            },
          },
        },

        orderBy: {
          dayNumber: "asc",
        },
      },

      // ALL STAY AMENITIES
      stays: {
        select: {
          amenities: true,
        },
      },
    },
  },

} satisfies Prisma.EventSelect);

// ======================================================
// GET PUBLISHED EVENTS BY USER VISIBILITY
// ======================================================

// export const findUserPublishedEvents = async (
//   visibility: EventVisibility,
//   page: number,
//   limit: number,
//   now: Date
// ) => {
//   const skip = (page - 1) * limit;

//   // Common event filters
//   const where: Prisma.EventWhereInput = {
//     status: "PUBLISHED",

//     isDeleted: false,

//     deletedAt: null,

//     visibility,

//     dates: {
//       some: {
//         status: "SCHEDULED",

//         startDateTime: {
//           gt: now,
//         },
//       },
//     },
//   };

//   return prisma.$transaction(
//     async (tx) => {
//       // Find event IDs ordered by nearest upcoming date
//       const eventDates = await tx.eventDate.groupBy({
//         by: ["eventId"],

//         where: {
//           status: "SCHEDULED",

//           startDateTime: {
//             gt: now,
//           },

//           event: {
//             is: where,
//           },
//         },

//         _min: {
//           startDateTime: true,
//         },

//         orderBy: [
//           {
//             _min: {
//               startDateTime: "asc",
//             },
//           },
//           {
//             eventId: "asc",
//           },
//         ],

//         skip,
//         take: limit,
//       });

//       const eventIds = eventDates.map(
//         (item) => item.eventId
//       );

//       // Fetch only required card fields
//       const events = await tx.event.findMany({
//         where: {
//           ...where,

//           id: {
//             in: eventIds,
//           },
//         },

//         select: getUserEventCardSelect(now),
//       });

//       // Maintain upcoming event order
//       const eventMap = new Map(
//         events.map((event) => [event.id, event])
//       );

//       const sortedEvents = eventIds.flatMap((id) => {
//         const event = eventMap.get(id);

//         return event ? [event] : [];
//       });

//       // Total matching events
//       const total = await tx.event.count({
//         where,
//       });

//       return {
//         events: sortedEvents,
//         total,
//       };
//     },

//     {
//       isolationLevel:
//         Prisma.TransactionIsolationLevel.RepeatableRead,

//       maxWait: 5000,
//       timeout: 15000,
//     }
//   );
// };

export const findUserPublishedEvents = async (
  visibility: EventVisibility,
  page: number,
  limit: number,
  now: Date,
  type: UserEventListType = "all",
  eventDurationType?: EventDurationType,
) => {
  const skip = (page - 1) * limit;

  // ==========================================
  // 1. COMMON EVENT DATE FILTER
  // ==========================================

  const dateWhere: Prisma.EventDateWhereInput = {
    status: EventDateStatus.SCHEDULED,

    startDateTime: {
      gte: now,
    },
  };

  // ==========================================
  // 2. WEEKEND DATE FILTER
  // ==========================================

  if (type === "weekend") {
    const weekendEnd = getWeekendEndDate(now);

    dateWhere.startDateTime = {
      gte: now,
      lt: weekendEnd,
    };
  }

  // ==========================================
  // 3. COMMON EVENT FILTER
  // ==========================================

 // ==========================================
// 3. COMMON EVENT FILTER
// ==========================================

const where: Prisma.EventWhereInput = {
  status: EventStatus.PUBLISHED,

  isDeleted: false,

  deletedAt: null,

  visibility,

  // SINGLE DAY / MULTI DAY FILTER

  ...(eventDurationType
    ? {
        eventDurationType,
      }
    : {}),

  // UPCOMING EVENT DATES

  dates: {
    some: dateWhere,
  },
};

  // ==========================================
  // 4. DEFAULT SORTING
  // ==========================================

  let orderBy: Prisma.EventOrderByWithRelationInput[] = [
    {
      publishedAt: "desc",
    },
    {
      createdAt: "desc",
    },
    {
      id: "asc",
    },
  ];

  // ==========================================
  // 5. TYPE BASED FILTERING
  // ==========================================

  switch (type) {
    // ALL EVENTS

    case "all": {
      break;
    }

    // TRENDING EVENTS

    case "trending": {
      where.isTrending = true;

      orderBy = [
        {
          trendingAt: {
            sort: "desc",
            nulls: "last",
          },
        },
        {
          publishedAt: "desc",
        },
        {
          id: "asc",
        },
      ];

      break;
    }

    // POPULAR EVENTS

    case "popular": {
      where.averageRating = {
        gt: 0,
      };

      where.totalReviews = {
        gt: 0,
      };

      orderBy = [
        {
          averageRating: "desc",
        },
        {
          totalReviews: "desc",
        },
        {
          publishedAt: "desc",
        },
        {
          id: "asc",
        },
      ];

      break;
    }

    // WEEKEND EVENTS

    case "weekend": {
      // Weekend date filter is already applied.
      // Nearest date ordering is handled below.

      break;
    }
  }

  // ==========================================
  // 6. EVENT CARD SELECT
  // ==========================================

  const select = {
    id: true,

    title: true,

    eventDurationType: true,

    tripType: true,

    visibility: true,

    isTrending: true,

    trendingAt: true,

    averageRating: true,

    totalReviews: true,

    category: true,

    // EVENT COVER PHOTO

    photos: {
      where: {
        photoType: EventPhotoType.EVENT,
      },

      orderBy: {
        sortOrder: "asc",
      },

      take: 1,

      select: {
        photoUrl: true,
      },
    },

    // UPCOMING EVENT DATES

    dates: {
      where: dateWhere,

      orderBy: {
        startDateTime: "asc",
      },

      select: {
        id: true,

        startDateTime: true,

        endDateTime: true,

        timezone: true,

        isPrimary: true,

        isMoreDate: true,
      },
    },

    // VENUE DETAILS

    venue: {
      select: {
        venueName: true,

        fullAddress: true,

        distanceFromCity: true,

        landmark: true,
      },
    },

    // PRICE TYPE

    priceType: true,

    // CAPACITY

    totalCapacity: true,

    menCapacity: true,

    womenCapacity: true,

    otherCapacity: true,

    coupleCapacity: true,

    // ENTRY PRICE

    menEntryPrice: true,

    womenEntryPrice: true,

    otherEntryPrice: true,

    coupleEntryPrice: true,

    // DISCOUNT PERCENTAGE

    menDiscountPercentage: true,

    womenDiscountPercentage: true,

    otherDiscountPercentage: true,

    coupleDiscountPercentage: true,

    // DISCOUNTED PRICE

    menDiscountedPrice: true,

    womenDiscountedPrice: true,

    otherDiscountedPrice: true,

    coupleDiscountedPrice: true,

    // CROWD DETAILS

    minAge: true,

    maxAge: true,

    groupSize: true,

    // TRIP DETAILS

    tripDetails: {
      select: {
        totalDays: true,

        journeyThere: true,

        journeyBack: true,

        pickupCity: true,

        pickupPoint: true,

        exactPickupSpot: true,

        destinationPlace: true,

        destinationArea: true,

        stays: {
          select: {
            amenities: true,
          },
        },

        days: {
          orderBy: {
            dayNumber: "asc",
          },

          select: {
            dayNumber: true,

            stay: {
              select: {
                amenities: true,
              },
            },
          },
        },
      },
    },

    // LIKE COUNT

    _count: {
      select: {
        likes: true,
      },
    },
  } satisfies Prisma.EventSelect;

  // ==========================================
  // 7. WEEKEND EVENTS - NEAREST DATE FIRST
  // ==========================================

  if (type === "weekend") {
    return prisma.$transaction(async (tx) => {
      const groupedDates = await tx.eventDate.groupBy({
        by: ["eventId"],

        where: {
          ...dateWhere,

          event: {
            is: where,
          },
        },

        _min: {
          startDateTime: true,
        },

        orderBy: [
          {
            _min: {
              startDateTime: "asc",
            },
          },
          {
            eventId: "asc",
          },
        ],

        skip,

        take: limit,
      });

      const eventIds = groupedDates.map(
        (date) => date.eventId,
      );

      const [events, total] = await Promise.all([
        tx.event.findMany({
          where: {
            ...where,

            id: {
              in: eventIds,
            },
          },

          select,
        }),

        tx.event.count({
          where,
        }),
      ]);

      const eventMap = new Map(
        events.map((event) => [
          event.id,
          event,
        ]),
      );

      const sortedEvents = eventIds.flatMap(
        (eventId) => {
          const event = eventMap.get(eventId);

          return event ? [event] : [];
        },
      );

      return {
        events: sortedEvents,
        total,
      };
    });
  }

  // ==========================================
  // 8. ALL / TRENDING / POPULAR EVENTS
  // ==========================================

  const [events, total] = await prisma.$transaction([
    prisma.event.findMany({
      where,

      select,

      orderBy,

      skip,

      take: limit,
    }),

    prisma.event.count({
      where,
    }),
  ]);

  return {
    events,
    total,
  };
};