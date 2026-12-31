
import { EventVisibility, Prisma } from "@prisma/client";
import { eventPaymentWindowMs, PendingEventPaymentError } from "../../payment/event-payment-window";
import { expireUnpaidEventBookings } from "../../payment/event-booking-expiry";

import {
  GetUserEventsQuery,
  TicketInput,
  UserEventServiceError,
} from "./userEvent.types";

import {
  getUserEventMembership,
  findUserPublishedEvents,
  findEventSeatData,
} from "./userEvent.repository";

import { prisma } from "../../../prisma/prismaClient";
import { getSeatCapacity, getEventDateBookingSummary, getEventRatingAndReviews, getPublicEventHostDetails, getPublicRelatedEvents, getWhosJoining } from "../../event-partner/events/event.details.helper";
import { getEventStartingPrice, normalizeUserEventGender } from "./userEvent.utils";
import type { CheckoutTicket } from "./userEvent.validation";

// ======================================================
// CONVERT DECIMAL TO NUMBER
// ======================================================

const decimalToNumber = (
  value: Prisma.Decimal | null,
): number | null => {
  return value === null
    ? null
    : value.toNumber();
};

// ======================================================
// GET DAY NAME FROM EVENT DATE
// ======================================================

const getDayName = (
  date: Date,
  timezone: string,
): string => {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    timeZone: timezone,
  }).format(date);
};

// ======================================================
// GET USER EVENTS SERVICE
// ======================================================


// export const getAllUserEventsService = async (
//   userId: string | null,
//   query: GetUserEventsQuery,
// ) => {
//   const now = new Date();

//   const { page, limit } = query;

//   // STEP 1 - Resolve guest or authenticated user membership

//  const membership = userId
//   ? await getUserEventMembership(userId, now)
//   : {
//       packageType: "FREE" as const,

//       visibility: EventVisibility.FREE_AND_PREMIUM,
//     };

//   console.log("[USER EVENTS] Membership:", {
//     userId,
//     isAuthenticated: !!userId,
//     packageType: membership.packageType,
//     visibility: membership.visibility,
//   });

//   // STEP 2 - Get published events based on visibility

//   const { events, total } =
//     await findUserPublishedEvents(
//       membership.visibility,
//       page,
//       limit,
//       now,
//     );

//   // STEP 3 - Format event card response

//   const items = events.map((event) => {
//     // Nearest upcoming event date

//     const eventDate = event.dates[0] ?? null;

//     // Merge all stay amenities without duplicates

//     const amenities = [
//       ...new Set(
//         event.tripDetails?.stays.flatMap(
//           (stay) => stay.amenities,
//         ) ?? [],
//       ),
//     ];

//     return {
//       // BASIC DETAILS

//       eventId: event.id,

//       title: event.title,

//       eventDurationType: event.eventDurationType,

//       tripType: event.tripType,

//       visibility: event.visibility,

//       category: event.category,

//       coverPhoto:
//         event.photos[0]?.photoUrl ?? null,

//       // EVENT DATE DETAILS

//       eventDateId: eventDate?.id ?? null,

//       startDateTime:
//         eventDate?.startDateTime ?? null,

//       startDay: eventDate
//         ? getDayName(
//             eventDate.startDateTime,
//             eventDate.timezone,
//           )
//         : null,

//       endDateTime:
//         eventDate?.endDateTime ?? null,

//       timezone:
//         eventDate?.timezone ?? null,

//       // ALL UPCOMING EVENT DATES

//       dates: event.dates.map((date) => ({
//         eventDateId: date.id,

//         startDateTime: date.startDateTime,

//         startDay: getDayName(
//           date.startDateTime,
//           date.timezone,
//         ),

//         endDateTime: date.endDateTime,

//         timezone: date.timezone,

//         isPrimary: date.isPrimary,

//         isMoreDate: date.isMoreDate,
//       })),

//     // VENUE DETAILS

// venueName:
//   event.venue?.venueName ?? null,

// fullAddress:
//   event.venue?.fullAddress ?? null,

// distanceFromCity:
//   event.venue?.distanceFromCity ?? null,

// landmark:
//   event.venue?.landmark ?? null,

//       // PRICE TYPE

//       priceType: event.priceType,

//       // CAPACITY

//       totalCapacity: event.totalCapacity,

//       menCapacity: event.menCapacity,

//       womenCapacity: event.womenCapacity,

//       otherCapacity: event.otherCapacity,

//       coupleCapacity: event.coupleCapacity,

//       // ENTRY PRICES

//       menEntryPrice: decimalToNumber(
//         event.menEntryPrice,
//       ),

//       womenEntryPrice: decimalToNumber(
//         event.womenEntryPrice,
//       ),

//       otherEntryPrice: decimalToNumber(
//         event.otherEntryPrice,
//       ),

//       coupleEntryPrice: decimalToNumber(
//         event.coupleEntryPrice,
//       ),

//       // DISCOUNT PERCENTAGES

//       menDiscountPercentage: decimalToNumber(
//         event.menDiscountPercentage,
//       ),

//       womenDiscountPercentage: decimalToNumber(
//         event.womenDiscountPercentage,
//       ),

//       otherDiscountPercentage: decimalToNumber(
//         event.otherDiscountPercentage,
//       ),

//       coupleDiscountPercentage: decimalToNumber(
//         event.coupleDiscountPercentage,
//       ),

//       // DISCOUNTED PRICES

//       menDiscountedPrice: decimalToNumber(
//         event.menDiscountedPrice,
//       ),

//       womenDiscountedPrice: decimalToNumber(
//         event.womenDiscountedPrice,
//       ),

//       otherDiscountedPrice: decimalToNumber(
//         event.otherDiscountedPrice,
//       ),

//       coupleDiscountedPrice: decimalToNumber(
//         event.coupleDiscountedPrice,
//       ),

//       // AGE AND GROUP

//       minAge: event.minAge,

//       maxAge: event.maxAge,

//       groupSize: event.groupSize,

//       // MULTI DAY TRIP DETAILS

//       totalDays:
//         event.eventDurationType === "SINGLE_DAY"
//           ? 1
//           : event.tripDetails?.totalDays ?? null,

//       dayNumber:
//         event.tripDetails?.days.map(
//           (day) => day.dayNumber,
//         ) ?? [],

//       journeyThere:
//         event.tripDetails?.journeyThere ?? null,

//       journeyBack:
//         event.tripDetails?.journeyBack ?? null,

//       amenities,

//       pickupCity:
//         event.tripDetails?.pickupCity ?? null,

//       pickupPoint:
//         event.tripDetails?.pickupPoint ?? null,

//       exactPickupSpot:
//         event.tripDetails?.exactPickupSpot ?? null,

//       destinationPlace:
//         event.tripDetails?.destinationPlace ?? null,

//       destinationArea:
//         event.tripDetails?.destinationArea ?? null,

//       // DAY WISE AMENITIES

//       tripDays:
//         event.tripDetails?.days.map((day) => ({
//           dayNumber: day.dayNumber,

//           amenities: day.stay?.amenities ?? [],
//         })) ?? [],
//     };
//   });

//   // STEP 4 - Return response

//   return {
//     isAuthenticated: !!userId,

//     packageType: membership.packageType,

//     visibility: membership.visibility,

//     items,

//     pagination: {
//       page,
//       limit,
//       total,

//       totalPages: Math.ceil(total / limit),

//       hasNextPage: page * limit < total,

//       hasPreviousPage: page > 1,
//     },
//   };
// };

const getAllowedEventVisibilities = (visibility: EventVisibility): EventVisibility[] =>
  visibility === EventVisibility.VIP_AND_VIP_ELITE
    ? [EventVisibility.FREE_AND_PREMIUM, EventVisibility.VIP_AND_VIP_ELITE]
    : [EventVisibility.FREE_AND_PREMIUM];

export const getAllUserEventsService = async (
  userId: string | null,
  query: GetUserEventsQuery,
) => {
  const now = new Date();

const {
  type = "all",
  search,
  city,
    categoryId,
  when = "any",
  budget = "any",
  sortBy = "recommended",
  eventDurationType,
  page,
  limit,
} = query;

  // ==========================================
  // 1. RESOLVE USER MEMBERSHIP
  // ==========================================

  const membership = userId
    ? await getUserEventMembership(userId, now)
    : {
        packageType: "FREE" as const,

        visibility:
          EventVisibility.FREE_AND_PREMIUM,
      };

  console.log("[USER EVENTS] Membership:", {
    userId,

    isAuthenticated: !!userId,

    packageType: membership.packageType,

    visibility: membership.visibility,

    type,

    page,

    limit,
  });

  // ==========================================
// RESOLVE AUTHENTICATED USER GENDER
// ==========================================

const userProfile = userId
  ? await prisma.user.findUnique({
      where: {
        id: userId,
      },

      select: {
        gender: true,
      },
    })
  : null;

const userGender = normalizeUserEventGender(
  userProfile?.gender,
);

console.log("[USER EVENTS] User gender:", {
  isAuthenticated: !!userId,

  userGender,

  pricingMode: userGender
    ? "GENDER_BASED"
    : "ALL_TICKET_TYPES",
});

// ==========================================
// 2. FETCH EVENTS BASED ON FILTERS
// ==========================================

const { events, total } =
  await findUserPublishedEvents(
    getAllowedEventVisibilities(membership.visibility),

    page,

    limit,

    now,

    type,

    eventDurationType,

    {
      search,
      city,

      categoryId,

      when,

      budget,

      sortBy,

      userGender,
    },
  );

  // ==========================================
  // 3. GET USER LIKED EVENTS
  // ==========================================

  const eventIds = events.map(
    (event) => event.id,
  );

  const dateIds: string[] = [];
  const fallbackIds: string[] = [];
  for (const event of events) {
    const date = event.dates[0];
    if (!date) continue;
    dateIds.push(date.id);
    if (date.totalGuestCapacity == null && event.totalCapacity == null) {
      fallbackIds.push(date.id);
    }
  }

  const [{ bookedSeats, inventories }, retryDates, userLikedEvents] = await Promise.all([
    findEventSeatData(dateIds, fallbackIds),
    getRetryPaymentDates(userId, dateIds, now),
    userId && eventIds.length > 0
      ? prisma.eventLike.findMany({
          where: {
            userId,

            eventId: {
              in: eventIds,
            },
          },

          select: {
            eventId: true,
          },
        })
      : [],
  ]);

  // ==========================================
  // 4. PREPARE USER LIKED EVENT IDS
  // ==========================================

  const userLikedEventIds = new Set<string>(
    userLikedEvents.map(
      (like) => like.eventId,
    ),
  );

  // ==========================================
  // 5. FORMAT EVENT CARD RESPONSE
  // ==========================================

  const items = events.map((event) => {
    const eventDate = event.dates[0] ?? null;
    const totalCapacity = eventDate?.totalGuestCapacity ?? event.totalCapacity ??
      getSeatCapacity(
        event,
        eventDate ?? { totalGuestCapacity: null },
        inventories.filter(row => row.eventDateId === eventDate?.id),
      ).totalCapacity;
    const totalBookedSeats = eventDate ? bookedSeats.get(eventDate.id) ?? 0 : 0;

    // Merge amenities without duplicates

    const amenities = [
      ...new Set(
        event.tripDetails?.stays.flatMap(
          (stay) => stay.amenities,
        ) ?? [],
      ),
    ];

    return {
      // ======================================
      // BASIC DETAILS
      // ======================================

      eventId: event.id,

      bookingSummary: {
        canRetryPayment: !!eventDate && retryDates.has(eventDate.id),
        totalCapacity,
        totalRemainingSeats: Math.max(totalCapacity - totalBookedSeats, 0),
      },

      title: event.title,

      eventDurationType:
        event.eventDurationType,

      tripType: event.tripType,

      visibility: event.visibility,

      category: event.category,

      coverPhoto:
        event.photos[0]?.photoUrl ?? null,

      // ======================================
      // TRENDING DETAILS
      // ======================================

      isTrending: event.isTrending,

      trendingAt: event.trendingAt,

      // ======================================
      // RATING AND POPULARITY
      // ======================================

      averageRating: decimalToNumber(
        event.averageRating,
      ),

      totalReviews: event.totalReviews,

      // ======================================
      // EVENT LIKES
      // ======================================

      totalLikes: event._count.likes,

      isLiked: userLikedEventIds.has(
        event.id,
      ),

      // ======================================
      // EVENT DATE DETAILS
      // ======================================

      eventDateId: eventDate?.id ?? null,

      startDateTime:
        eventDate?.startDateTime ?? null,

      startDay: eventDate
        ? getDayName(
            eventDate.startDateTime,
            eventDate.timezone,
          )
        : null,

      endDateTime:
        eventDate?.endDateTime ?? null,

      timezone:
        eventDate?.timezone ?? null,

      // ======================================
      // ALL MATCHING UPCOMING DATES
      // ======================================

      dates: event.dates.map((date) => ({
        eventDateId: date.id,

        startDateTime: date.startDateTime,

        startDay: getDayName(
          date.startDateTime,
          date.timezone,
        ),

        endDateTime: date.endDateTime,

        timezone: date.timezone,

        isPrimary: date.isPrimary,

        isMoreDate: date.isMoreDate,
      })),

      // ======================================
      // VENUE DETAILS
      // ======================================

      venueName:
        event.venue?.venueName ?? null,

      fullAddress:
        event.venue?.fullAddress ?? null,

      distanceFromCity:
        event.venue?.distanceFromCity ?? null,

      landmark:
        event.venue?.landmark ?? null,

      // ======================================
      // PRICE TYPE
      // ======================================
priceType: event.priceType,

startingPrice: getEventStartingPrice(
  event,
  userGender,
),
      // ======================================
      // CAPACITY
      // ======================================

      totalCapacity: event.totalCapacity,

      menCapacity: event.menCapacity,

      womenCapacity: event.womenCapacity,

      otherCapacity: event.otherCapacity,

      coupleCapacity: event.coupleCapacity,

      // ======================================
      // ENTRY PRICES
      // ======================================

      menEntryPrice: decimalToNumber(
        event.menEntryPrice,
      ),

      womenEntryPrice: decimalToNumber(
        event.womenEntryPrice,
      ),

      otherEntryPrice: decimalToNumber(
        event.otherEntryPrice,
      ),

      coupleEntryPrice: decimalToNumber(
        event.coupleEntryPrice,
      ),

      // ======================================
      // DISCOUNT PERCENTAGES
      // ======================================

      menDiscountPercentage: decimalToNumber(
        event.menDiscountPercentage,
      ),

      womenDiscountPercentage: decimalToNumber(
        event.womenDiscountPercentage,
      ),

      otherDiscountPercentage: decimalToNumber(
        event.otherDiscountPercentage,
      ),

      coupleDiscountPercentage: decimalToNumber(
        event.coupleDiscountPercentage,
      ),

      // ======================================
      // DISCOUNTED PRICES
      // ======================================

      menDiscountedPrice: decimalToNumber(
        event.menDiscountedPrice,
      ),

      womenDiscountedPrice: decimalToNumber(
        event.womenDiscountedPrice,
      ),

      otherDiscountedPrice: decimalToNumber(
        event.otherDiscountedPrice,
      ),

      coupleDiscountedPrice: decimalToNumber(
        event.coupleDiscountedPrice,
      ),

      // ======================================
      // AGE AND GROUP
      // ======================================

      minAge: event.minAge,

      maxAge: event.maxAge,

      groupSize: event.groupSize,

      // ======================================
      // MULTI DAY TRIP DETAILS
      // ======================================

      totalDays:
        event.eventDurationType === "SINGLE_DAY"
          ? 1
          : event.tripDetails?.totalDays ?? null,

      dayNumber:
        event.tripDetails?.days.map(
          (day) => day.dayNumber,
        ) ?? [],

      journeyThere:
        event.tripDetails?.journeyThere ?? null,

      journeyBack:
        event.tripDetails?.journeyBack ?? null,

      amenities,

      pickupCity:
        event.tripDetails?.pickupCity ?? null,

      pickupPoint:
        event.tripDetails?.pickupPoint ?? null,

      exactPickupSpot:
        event.tripDetails?.exactPickupSpot ?? null,

      destinationPlace:
        event.tripDetails?.destinationPlace ?? null,

      destinationArea:
        event.tripDetails?.destinationArea ?? null,

      // ======================================
      // DAY WISE AMENITIES
      // ======================================

      tripDays:
        event.tripDetails?.days.map((day) => ({
          dayNumber: day.dayNumber,

          amenities: day.stay?.amenities ?? [],
        })) ?? [],
    };
  });


// ==========================================
// 6. RETURN RESPONSE WITH PAGINATION
// ==========================================

return {
  isAuthenticated: !!userId,

  packageType: membership.packageType,

  visibility: membership.visibility,

  type,

  eventDurationType:
    eventDurationType ?? null,

  // APPLIED FILTERS

  filters: {
    search: search ?? null,
 categoryId: categoryId ?? null,
    when,

    budget,

    sortBy,

    eventDurationType:
      eventDurationType ?? null,
  },

  // TOTAL MATCHING RESULTS

  resultCount: total,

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

// ======================================================
// GET PUBLISHED USER EVENT DETAILS BY ID
// ======================================================

const publicReviewQuery = {
  where: { status: "PUBLISHED", isDeleted: false, deletedAt: null },
  orderBy: { createdAt: "desc" },
  select: {
    id: true,
    rating: true,
    comment: true,
    createdAt: true,
    isAnonymous: true,
    isVerifiedGuest: true,
    reply: true,
    repliedAt: true,
    user: { select: { id: true, full_name: true } },
  },
} as const;

function summarizePublicReviews<T extends {
  rating: number;
  isAnonymous: boolean;
  user: { id: string; full_name: string | null };
}>(items: T[]) {
  const totalReviews = items.length;
  const usersByRating = new Map(
    [1, 2, 3, 4, 5].map(stars => [stars, new Set<string>()] as const),
  );
  let sum = 0;
  for (const { rating, user } of items) {
    sum += rating;
    usersByRating.get(rating)?.add(user.id);
  }
  return {
    averageRating: totalReviews ? Number((sum / totalReviews).toFixed(1)) : 0,
    totalReviews,
    ratingCounts: Object.fromEntries(
      Array.from(usersByRating, ([stars, users]) => [stars, users.size]),
    ),
    reviews: items.map(({ user, ...review }) => ({
      ...review,
      user: review.isAnonymous ? null : { id: user.id, fullName: user.full_name },
    })),
  };
}

export const getUserEventByIdService = async (
  eventId: string,
  userId: string | null,
) => {
  const published = await prisma.eventReactivation.findFirst({
    where: { eventId, status: "PUBLISHED" },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });

  return published
    ? getUserReactivationByIdService(published.id, userId)
    : getEventDetailsForDateSource(eventId, userId, null);
};

const getEventDetailsForDateSource = async (
  eventId: string,
  userId: string | null,
  reactivationId: string | null,
) => {
  const now = new Date();

 

  // ====================================================
  // STEP 1 - RESOLVE USER MEMBERSHIP
  // ====================================================

  const membership = userId
    ? await getUserEventMembership(userId, now)
    : {
        packageType: "FREE" as const,
        visibility: EventVisibility.FREE_AND_PREMIUM,
      };

  // ====================================================
  // STEP 2 - RESOLVE ALLOWED EVENT VISIBILITIES
  // ====================================================

  const allowedVisibilities = getAllowedEventVisibilities(membership.visibility);

 

  // ====================================================
  // STEP 3 - AVAILABLE EVENT DATE FILTER
  // ====================================================

const availableDateWhere: Prisma.EventDateWhereInput = {
  reactivationId: reactivationId,
};

  // ====================================================
  // STEP 4 - FETCH COMPLETE EVENT DETAILS
  // ====================================================
const event = await prisma.event.findFirst({
  where: {
    id: eventId,

    isDeleted: false,

    deletedAt: null,

    visibility: {
      in: allowedVisibilities,
    },
  },


    select: {
      // ================================================
      // BASIC EVENT DETAILS
      // ================================================

      id: true,
      isTrending: true,

      businessDetailsId: true,

      _count: {
        select: { likes: true },
      },

      likes: userId
        ? {
            where: { userId },
            select: { eventId: true },
            take: 1,
          }
        : false,

      bookings: userId
        ? {
            where: {
              userId,
              status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED"] },
            },
            select: { id: true },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 1,
          }
        : false,

      eventDurationType: true,

      tripType: true,

      categoryId: true,

      title: true,

      tagline: true,

      about: true,

      visibility: true,

      highlightsCaption: true,

      experienceSubtitle: true,

      // ================================================
      // ORGANIZER BUSINESS DETAILS
      // ================================================

      businessDetails: {
        select: {
          id: true,

          legalName: true,

          brandName: true,

          logoUrl: true,

          gstVerificationStatus: true,

          panVerificationStatus: true,

          mcaVerificationStatus: true,

          _count: {
            select: {
              events: {
                where: {
                  isDeleted: false,

                  deletedAt: null,
                },
              },
            },
          },
        },
      },

      // ================================================
      // EVENT CATEGORY
      // ================================================

      category: {
        select: {
          id: true,

          label: true,

          value: true,

          icon: true,

          eventDurationType: true,

          sortOrder: true,

          isActive: true,
        },
      },

      // ================================================
      // EVENT AND HIGHLIGHT PHOTOS
      // ================================================

      photos: {
        where: {
          photoType: {
            in: ["EVENT", "HIGHLIGHT"],
          },
        },

        orderBy: {
          sortOrder: "asc",
        },

        select: {
          id: true,

          eventId: true,

          photoUrl: true,

          photoType: true,

          sortOrder: true,

          createdAt: true,

          updatedAt: true,
        },
      },

      // ================================================
      // EVENT DATES
      // ================================================

      dates: {
        where: availableDateWhere,

        orderBy: {
          startDateTime: "asc",
        },

        select: {
          id: true,

          eventId: true,

          startDateTime: true,

          endDateTime: true,

          gateOpensAt: true,

          timezone: true,

          status: true,

          isPrimary: true,

          isMoreDate: true,

          reactivationId: true,

          // NEW - DATE WISE CAPACITY

          totalGuestCapacity: true,

          // NEW - BOOKING CONFIGURATION

          bookingOpensAt: true,

          bookingClosesAt: true,

          isBookingEnabled: true,
        },
      },

      // ================================================
      // EVENT VENUE
      // ================================================

      venue: {
        select: {
          id: true,

          venueName: true,

          fullAddress: true,

          venueType: true,

          venueCapacity: true,

          whySpecial: true,

          tags: true,

          photoUrl: true,

          exactMeetingPoint: true,

          distanceFromCity: true,

          landmark: true,

          parking: true,

          publicTransport: true,

          googleMapsLink: true,

          latitude: true,

          longitude: true,
        },
      },

      // ================================================
      // SINGLE DAY EVENT EXPERIENCE
      // ================================================

      experience: {
        orderBy: {
          sortOrder: "asc",
        },

        select: {
          id: true,

          icon: true,

          time: true,

          title: true,

          description: true,

          photoUrl: true,

          tags: true,

          location: true,

          sortOrder: true,
        },
      },

      // ================================================
      // EVENT PRICE TYPE
      // ================================================

      priceType: true,

      // ================================================
      // EVENT CAPACITY
      // ================================================

      totalCapacity: true,

      menCapacity: true,

      womenCapacity: true,

      otherCapacity: true,

      coupleCapacity: true,

      // ================================================
      // ORIGINAL ENTRY PRICES
      // ================================================

      menEntryPrice: true,

      womenEntryPrice: true,

      otherEntryPrice: true,

      coupleEntryPrice: true,

      // ================================================
      // DISCOUNT PERCENTAGES
      // ================================================

      menDiscountPercentage: true,

      womenDiscountPercentage: true,

      otherDiscountPercentage: true,

      coupleDiscountPercentage: true,

      // ================================================
      // DISCOUNTED ENTRY PRICES
      // ================================================

      menDiscountedPrice: true,

      womenDiscountedPrice: true,

      otherDiscountedPrice: true,

      coupleDiscountedPrice: true,

      // ================================================
      // BOOKING CONFIGURATION
      // ================================================

      maxTicketsPerPerson: true,

      waitlistEnabled: true,

      // ================================================
      // CROWD AND AGE DETAILS
      // ================================================

      crowdMix: true,

      minAge: true,

      maxAge: true,

      groupSize: true,

      intent: true,

      // ================================================
      // EVENT INCLUSIONS
      // ================================================

      included: true,

      notIncluded: true,

      // ================================================
      // BEFORE YOU GO
      // ================================================

      whatToBring: true,

      dressCode: true,

      // ================================================
      // GROUP CHAT DETAILS
      // ================================================

      groupChatTitle: true,

      groupChatDescription: true,

      groupChatOpensAt: true,

      // ================================================
      // EVENT REMINDERS
      // ================================================

      reminderTitle: true,

      reminderDescription: true,

      reminderTimes: true,

      // ================================================
      // EVENT HOST DETAILS
      // ================================================

      hostId: true,

      hostPhotoUrl: true,

      hostTitle: true,

      hostSpeciality: true,

      hostLanguages: true,

      hostMessage: true,

      // ================================================
      // AFTER EVENT
      // ================================================

      afterEventLine: true,

      // ================================================
      // EVENT POLICIES
      // ================================================

      cancellationPolicy: true,

      cancellationDescription: true,

      cancellationPolicyId: true,
      cancellationPolicyConfig: true,

      refundPolicy: true,

      reschedulingPolicy: true,

      // ================================================
      // SAFETY AND RULES
      // ================================================

      rules: true,

      safetyOptions: true,

      // ================================================
      // MULTI DAY TRIP DETAILS
      // ================================================

      tripDetails: {
        include: {
          // COMPLETE DAY WISE ITINERARY

          days: {
            orderBy: {
              dayNumber: "asc",
            },

            include: {
              stops: {
                orderBy: {
                  sortOrder: "asc",
                },
              },

              games: {
                orderBy: {
                  sortOrder: "asc",
                },
              },

              stay: true,
            },
          },

          // COMPLETE STAY DETAILS

          stays: true,

          // PLACES TO VISIT

          places: {
            orderBy: {
              sortOrder: "asc",
            },
          },

          // ROOM OPTIONS

          roomOptions: {
            orderBy: {
              sortOrder: "asc",
            },
          },
        },
      },

      // ================================================
      // EVENT FAQS
      // ================================================

      faqs: {
        orderBy: {
          sortOrder: "asc",
        },

        select: {
          id: true,

          question: true,

          answer: true,

          sortOrder: true,
        },
      },

      // ================================================
      // EVENT RATINGS
      // ================================================

      averageRating: true,

      totalReviews: true,

      // ================================================
      // PUBLICATION STATUS
      // ================================================

      status: true,

      publishedAt: true,
    },
  });

  // ====================================================
  // STEP 5 - VALIDATE EVENT ACCESS
  // ====================================================

if (!event) {
  throw new UserEventServiceError(
    "Event not found",
    404,
  );
}
const debugEvent = await prisma.event.findUnique({
  where: {
    id: eventId,
  },

  select: {
    id: true,
    title: true,
    status: true,
    visibility: true,
    isDeleted: true,
    deletedAt: true,
  },
});


if (debugEvent) {
  
}
  // ====================================================
  // STEP 6 - GET NEAREST UPCOMING EVENT DATE
  // ====================================================

 const eventDate =
  event.dates.find(
    (date) =>
      date.status === "SCHEDULED" &&
      date.startDateTime > now,
  ) ??
  [...event.dates].sort(
    (a, b) =>
      b.startDateTime.getTime() -
      a.startDateTime.getTime(),
  )[0] ??
  null;

  // ====================================================
  // STEP 7 - FETCH NEW EVENT DETAILS
  // ====================================================

  const [
    businessReviews,
    host,
    bookingSummary,
    retryDates,
    ratingAndReviews,
    relatedEvents,
  ] = await Promise.all([
    event.businessDetailsId
      ? prisma.businessReview.findMany({
          ...publicReviewQuery,
          where: { ...publicReviewQuery.where, businessId: event.businessDetailsId },
          select: { ...publicReviewQuery.select, businessId: true, photos: true },
        })
      : [],

    // ================================================
    // COMPLETE PUBLIC HOST DETAILS
    // ================================================

    getPublicEventHostDetails(event),

    // ================================================
    // BOOKING AND SEAT AVAILABILITY
    // ================================================

    eventDate
      ? getEventDateBookingSummary(
          event,
          eventDate.id,
        )
      : Promise.resolve(null),

    getRetryPaymentDates(userId, eventDate ? [eventDate.id] : [], now),

    // ================================================
    // EVENT RATING AND REVIEWS
    // ================================================

    getEventRatingAndReviews(event.id),

    // ================================================
    // RELATED EVENTS FROM SAME CATEGORY
    // ================================================

    getPublicRelatedEvents(
      event.id,
      event.categoryId,
      allowedVisibilities,
    ),
  ]);

  // ====================================================
  // STEP 8 - WHO'S JOINING
  // ====================================================

  // ====================================================
// STEP 8 - WHO'S JOINING
// ====================================================

const viewerBooking =
  userId && eventDate
    ? await prisma.eventBooking.findFirst({
        where: {
          userId,

          eventId: event.id,

          eventDateId: eventDate.id,

          paymentStatus: "PAID",

          status: {
            in: [
              "CONFIRMED",
              "PARTIALLY_CANCELLED",
              "ATTENDED",
              "COMPLETED",
            ],
          },

          refundStatus: {
            not: "REFUNDED",
          },

          tickets: {
            some: {
              status: {
                in: [
                  "CONFIRMED",
                  "CHECKED_IN",
                  "CHECKED_OUT",
                  "ATTENDED",
                ],
              },
            },
          },
        },

        select: {
          id: true,
        },
      })
    : null;

// ====================================================
// STEP 8 - WHO'S JOINING
// ====================================================

const whosJoining = eventDate
  ? await getWhosJoining(
      event.id,
      eventDate.id,
      { includeTicketCounts: true },
    )
  : {
      totalBookedUsers: 0,
      users: [],
    };



  // ====================================================
  // STEP 9 - ORGANIZER BUSINESS DETAILS
  // ====================================================

  const {
    businessDetails,
    tripDetails,
    _count,
    likes,
    bookings,
    ...eventDetails
  } = event;

  // ====================================================
  // STEP 10 - ORGANIZER VERIFICATION
  // ====================================================

  const isVerifiedOrganizer = businessDetails
    ? (
        businessDetails.gstVerificationStatus ===
          "VERIFIED" ||
        businessDetails.panVerificationStatus ===
          "VERIFIED"
      ) &&
      businessDetails.mcaVerificationStatus ===
        "VERIFIED"
    : false;

  // ====================================================
  // STEP 11 - REMOVE PRIVATE TRIP INFORMATION
  // ====================================================

  const sanitizeStay = (
    stay: NonNullable<
      typeof tripDetails
    >["stays"][number],
  ) => {
    const {
      address,
      contact,
      ...publicStay
    } = stay;

    return publicStay;
  };

  const publicTripDetails = tripDetails
    ? (() => {
        const {
          vehicleOperator,
          vehicleModel,
          vehicleCapacity,
          vehicleSpecs,
          onBoard,
          safetyNoteTitle,
          safetyNote,
          stays,
          days,
          ...publicTrip
        } = tripDetails;

        return {
          ...publicTrip,
          pickupMapsLink:
            publicTrip.pickupMapsLink?.trim() ||
            event.venue?.googleMapsLink?.trim() ||
            null,

          stays: stays.map(sanitizeStay),

          days: days.map((day) => ({
            ...day,

            stay: day.stay
              ? sanitizeStay(day.stay)
              : null,
          })),
        };
      })()
    : null;

  // ====================================================
  // STEP 12 - PREPARE FINAL EVENT DETAILS RESPONSE
  // ====================================================

  const result = {
    // ================================================
    // ALL EXISTING EVENT DETAILS
    // ================================================

    ...eventDetails,

    isTrending: event.isTrending,
    trendingMessage: event.isTrending
      ? tripDetails?.pickupCity
        ? `Trending in ${tripDetails.pickupCity}`
        : "Trending"
      : null,

    // EVENT SOURCE
    eventSource: reactivationId ? "REACTIVATED" : "ORIGINAL",
    isReactivated: !!reactivationId,
    reactivationId,
    // Reserve the JSON field order for the reactivation response.
    ...(reactivationId && {
      reactivationStatus: undefined,
      reactivation: undefined,
      proposedDates: undefined,
      publishedDates: undefined,
      hasPublishedDates: undefined,
    }),

    totalLikes: _count.likes,
    isLiked: (likes?.length ?? 0) > 0,
    isTicketBooked: (bookings?.length ?? 0) > 0,
    bookingId: bookings?.[0]?.id ?? null,

    tripDetails: publicTripDetails,

    // ================================================
    // ORGANIZER DETAILS
    // ================================================

    organizer: businessDetails
      ? {
          businessId: businessDetails.id,

          legalName: businessDetails.legalName,

          brandName: businessDetails.brandName,

          logoUrl: businessDetails.logoUrl,

          isVerifiedOrganizer,

          totalEvents:
            businessDetails._count.events,
        }
      : null,

    // ================================================
    // USER MEMBERSHIP
    // ================================================

    isAuthenticated: !!userId,

    packageType: membership.packageType,

    currency: "INR",

    // ================================================
    // SELECTED EVENT DATE DETAILS
    // ================================================

    eventDateId: eventDate?.id ?? null,

    selectedEventDateId:
      eventDate?.id ?? null,

    startDateTime:
      eventDate?.startDateTime ?? null,

    endDateTime:
      eventDate?.endDateTime ?? null,

    startDay: eventDate
      ? getDayName(
          eventDate.startDateTime,
          eventDate.timezone,
        )
      : null,

    timezone: eventDate?.timezone ?? null,

    // ================================================
    // EVENT COVER PHOTO
    // ================================================

    coverPhoto:
      event.photos.find(
        (photo) => photo.photoType === "EVENT",
      )?.photoUrl ?? null,

    // ================================================
    // NEW - COMPLETE HOST DETAILS
    // ================================================

    host,

    // ================================================
    // NEW - BOOKING SUMMARY
    // ================================================

    bookingSummary: bookingSummary && {
      ...bookingSummary,
      canRetryPayment: !!eventDate && retryDates.has(eventDate.id),
    },

    // ================================================
    // NEW - WHO'S JOINING
    // ================================================

    whosJoining,

    // ================================================
    // NEW - EVENT RATING AND REVIEWS
    // ================================================

    averageRating:
      ratingAndReviews.averageRating,

    totalReviews:
      ratingAndReviews.totalReviews,

    businessReviews: summarizePublicReviews(businessReviews),

    // ================================================
    // NEW - RELATED EVENTS
    // ================================================

    relatedEventsCount: relatedEvents.length,

    relatedEvents,
  };

  // ====================================================
  // STEP 13 - SUCCESS LOG
  // ====================================================

 

  // ====================================================
  // STEP 14 - RETURN COMPLETE RESPONSE
  // ====================================================

  return result;
};

// ======================================================
// GET USER REACTIVATED EVENT DETAILS
// ======================================================
// ======================================================
// GET REACTIVATED EVENT DETAILS - ALL STATUSES
// ======================================================

export const getUserReactivationByIdService = async (
  reactivationId: string,
  userId: string | null,
) => {
  // ====================================================
  // STEP 1 - FETCH REACTIVATION REQUEST
  // ====================================================

  const reactivation =
    await prisma.eventReactivation.findFirst({
      where: {
        id: reactivationId,

        event: {
          is: {
            isDeleted: false,
            deletedAt: null,
          },
        },
      },

      select: {
        id: true,

        eventId: true,

        status: true,

        previousEventStatus: true,

        submittedAt: true,

        reviewedAt: true,

        approvedAt: true,

        rejectedAt: true,

        rejectionReason: true,

        publishedAt: true,

        pausedAt: true,

        pauseReason: true,

        expiredAt: true,

        completedAt: true,

        cancelledAt: true,

        cancellationReason: true,

        createdAt: true,

        updatedAt: true,

        // PROPOSED REACTIVATION DATES

        dates: {
          orderBy: {
            startDateTime: "asc",
          },

          select: {
            id: true,

            reactivationId: true,

            startDateTime: true,

            endDateTime: true,

            gateOpensAt: true,

            timezone: true,

            isPrimary: true,

            isMoreDate: true,
          },
        },
      },
    });

  // ====================================================
  // STEP 2 - VALIDATE REACTIVATION
  // ====================================================

  if (!reactivation) {
    throw new UserEventServiceError(
      "Reactivated event not found",
      404,
    );
  }

  // ====================================================
  // STEP 3 - FETCH COMPLETE ORIGINAL EVENT DETAILS
  // ====================================================

  const eventDetails =
    await getEventDetailsForDateSource(
      reactivation.eventId,
      userId,
      reactivation.id,
    );

  const {
    dates: proposedDates,
    ...reactivationDetails
  } = reactivation;

  // ====================================================
  // STEP 4 - PREPARE FINAL RESPONSE
  // ====================================================

  return {
    ...eventDetails,

    eventSource: "REACTIVATED",

    isReactivated: true,

    reactivationId: reactivation.id,

    reactivationStatus: reactivation.status,

    reactivation: reactivationDetails,

    // PROPOSED DATES - BEFORE PUBLICATION

    proposedDates,

    // ACTUAL EVENT DATES - AFTER PUBLICATION

    publishedDates: eventDetails.dates,

    hasPublishedDates:
      eventDetails.dates.length > 0,
  };
};
// ======================================================
// CALCULATE EVENT CHECKOUT WITH EXISTING TRANSACTION
// ======================================================
// Used by:
// 1. User checkout calculation API
// 2. Razorpay event booking creation
// 3. Other event payment integrations
//
// IMPORTANT:
// Do not create prisma.$transaction inside this function.
// Use the transaction client received from the caller.
// ======================================================

export const calculateEventCheckoutWithTx = async (
  tx: Prisma.TransactionClient,
  eventId: string,
  eventDateId: string,
  userId: string,
  tickets: TicketInput[],
  couponCode?: string,
) => {
  const now = new Date();

  // ==================================================
  // STEP 1 - GET EVENT DETAILS
  // ==================================================

  const event = await tx.event.findFirst({
    where: {
      id: eventId,
      isDeleted: false,
      deletedAt: null,
    },

    select: {
      id: true,
      title: true,

      eventDurationType: true,
      tripType: true,
      priceType: true,

      status: true,
      eventReactiveStatus: true,

      totalCapacity: true,
      maxTicketsPerPerson: true,

      // Individual ticket capacity

      menCapacity: true,
      womenCapacity: true,
      otherCapacity: true,

      // Individual original prices

      menEntryPrice: true,
      womenEntryPrice: true,
      otherEntryPrice: true,

      // Individual discount percentages

      menDiscountPercentage: true,
      womenDiscountPercentage: true,
      otherDiscountPercentage: true,

      // Individual discounted prices

      menDiscountedPrice: true,
      womenDiscountedPrice: true,
      otherDiscountedPrice: true,

      // Couple pricing

      coupleCapacity: true,
      coupleEntryPrice: true,
      coupleDiscountPercentage: true,
      coupleDiscountedPrice: true,
    },
  });

  if (!event) {
    throw new Error("Event not found");
  }

  // ==================================================
  // STEP 2 - VALIDATE EVENT STATUS
  // ==================================================

  if (event.status !== "PUBLISHED") {
    throw new Error(
      "This event is currently not available for booking",
    );
  }

  // ==================================================
  // STEP 3 - VALIDATE EVENT DATE
  // ==================================================

  const eventDate = await tx.eventDate.findFirst({
    where: {
      id: eventDateId,
      eventId,
    },

    select: {
      id: true,
      eventId: true,

      startDateTime: true,
      endDateTime: true,
      timezone: true,

      status: true,
      reactivationId: true,

      reactivation: {
        select: {
          id: true,
          status: true,
        },
      },
    },
  });

  if (!eventDate) {
    throw new Error("Event date not found");
  }

  if (eventDate.status !== "SCHEDULED") {
    throw new Error(
      "This event date is not available for booking",
    );
  }

  if (eventDate.startDateTime <= now) {
    throw new Error(
      "Booking is closed because the event has already started",
    );
  }

  if (
    eventDate.endDateTime &&
    eventDate.endDateTime <= now
  ) {
    throw new Error("This event date has expired");
  }

  // Validate reactivated event

  if (
    eventDate.reactivationId &&
    eventDate.reactivation?.status !== "PUBLISHED"
  ) {
    throw new Error(
      "This reactivated event is not available for booking",
    );
  }

  // ==================================================
  // STEP 4 - VALIDATE TICKETS
  // ==================================================

  if (
    !Array.isArray(tickets) ||
    tickets.length === 0
  ) {
    throw new Error("Tickets are required");
  }

  const validTicketTypes = [
    "MEN",
    "WOMEN",
    "OTHER",
    "COUPLE",
  ];

  const selectedTicketTypes = new Set<string>();

  let requestedTicketCount = 0;
  let requestedGuestCount = 0;

  for (const ticket of tickets) {
    const quantity = Number(ticket.quantity);

    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 100
    ) {
      throw new Error("Invalid ticket quantity");
    }

    if (
      !validTicketTypes.includes(ticket.ticketType)
    ) {
      throw new Error("Invalid ticket type");
    }

    if (
      selectedTicketTypes.has(ticket.ticketType)
    ) {
      throw new Error(
        "Duplicate ticket type is not allowed",
      );
    }

    selectedTicketTypes.add(ticket.ticketType);

    // Couples trip only supports COUPLE tickets

    if (
      event.priceType === "PER_COUPLE" &&
      ticket.ticketType !== "COUPLE"
    ) {
      throw new Error(
        "Only couple tickets are allowed for this event",
      );
    }

    // Single-day and group trips

    if (
      event.priceType === "PER_PERSON" &&
      ticket.ticketType === "COUPLE"
    ) {
      throw new Error(
        "Couple tickets are not available for this event",
      );
    }

    requestedTicketCount += quantity;

    requestedGuestCount +=
      ticket.ticketType === "COUPLE"
        ? quantity * 2
        : quantity;
  }

  // ==================================================
  // STEP 5 - CHECK EXISTING RESERVED TICKETS
  // ==================================================

  const reservedTickets =
    await tx.eventBookingTicket.groupBy({
      by: ["ticketType"],

      where: {
        status: {
          in: [
            "PENDING",
            "CONFIRMED",
            "ATTENDED",
          ],
        },

        booking: {
          eventId,
          eventDateId,

          status: {
            in: [
              "PENDING",
              "PAYMENT_PENDING",
              "CONFIRMED",
              "ATTENDED",
              "REFUND_PENDING",
            ],
          },
        },
      },

      _count: {
        _all: true,
      },
    });

  const bookedCapacity = {
    MEN: 0,
    WOMEN: 0,
    OTHER: 0,
    COUPLE: 0,
  };

  for (const item of reservedTickets) {
    bookedCapacity[item.ticketType] =
      item._count._all;
  }

  const totalBookedGuests =
    bookedCapacity.MEN +
    bookedCapacity.WOMEN +
    bookedCapacity.OTHER +
    bookedCapacity.COUPLE * 2;

  // ==================================================
  // STEP 6 - CHECK MAXIMUM TICKETS PER PERSON
  // ==================================================

  const pendingBooking = await tx.eventBooking.findFirst({
    where: {
      userId, eventId, eventDateId,
      status: { in: ["PENDING", "PAYMENT_PENDING"] },
      paymentStatus: { in: ["UNPAID", "PROCESSING"] },
      cancelledAt: null,
      expiredAt: null,
      createdAt: { gt: new Date(now.getTime() - eventPaymentWindowMs) },
      // Older bookings have no stored expiry. Resume uses the same ten-minute limit.
      OR: [{ expiresAt: { gt: now } }, { expiresAt: null }],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, bookingNumber: true, totalAmount: true, ticketCount: true,
      createdAt: true, expiresAt: true,
    },
  });

  const existingUserTicketCount =
    await tx.eventBookingTicket.count({
      where: {
        status: {
          in: [
            "PENDING",
            "CONFIRMED",
            "ATTENDED",
          ],
        },

        booking: {
          userId,
          eventId,
          eventDateId,

          status: {
            in: [
              "PENDING",
              "PAYMENT_PENDING",
              "CONFIRMED",
              "ATTENDED",
              "REFUND_PENDING",
            ],
          },
        },
      },
    });

  if (
    existingUserTicketCount +
      requestedTicketCount >
    event.maxTicketsPerPerson
  ) {
    if (pendingBooking && requestedTicketCount <= event.maxTicketsPerPerson) {
      throw new PendingEventPaymentError({
        bookingId: pendingBooking.id,
        bookingNumber: pendingBooking.bookingNumber,
        totalAmount: pendingBooking.totalAmount.toNumber(),
        ticketCount: pendingBooking.ticketCount,
        expiresAt: new Date(Math.min(
          pendingBooking.createdAt.getTime() + eventPaymentWindowMs,
          pendingBooking.expiresAt?.getTime() ?? Infinity,
          eventDate.startDateTime.getTime(),
        )),
      });
    }
    throw new Error(
      `Maximum ${event.maxTicketsPerPerson} ticket(s) allowed per person for this event date`,
    );
  }

  // ==================================================
  // STEP 7 - CHECK TOTAL EVENT CAPACITY
  // ==================================================

  if (
    event.totalCapacity !== null &&
    totalBookedGuests + requestedGuestCount >
      event.totalCapacity
  ) {
    throw new Error(
      "Requested tickets exceed available event capacity",
    );
  }

  // ==================================================
  // STEP 8 - GET GLOBAL PLATFORM FEE AND GST
  // ==================================================

  const globalAmount =
    await tx.globalAmount.findFirst({
      orderBy: {
        createdAt: "desc",
      },
    });

  const gstPercentage =
    globalAmount?.gst ??
    new Prisma.Decimal(0);

  const platformFee =
    globalAmount?.eventPlatformFee ??
    new Prisma.Decimal(0);

  if (
    gstPercentage.lt(0) ||
    gstPercentage.gt(100) ||
    platformFee.lt(0)
  ) {
    throw new Error(
      "Invalid checkout fee configuration",
    );
  }

  // ==================================================
  // STEP 9 - PREPARE TICKET PRICING CONFIGURATION
  // ==================================================

  const ticketPricing = {
    MEN: {
      capacity: event.menCapacity ?? 0,

      originalPrice: event.menEntryPrice,

      discountedPrice: event.menDiscountedPrice,

      discountPercentage:
        event.menDiscountPercentage,
    },

    WOMEN: {
      capacity: event.womenCapacity ?? 0,

      originalPrice: event.womenEntryPrice,

      discountedPrice:
        event.womenDiscountedPrice,

      discountPercentage:
        event.womenDiscountPercentage,
    },

    OTHER: {
      capacity: event.otherCapacity ?? 0,

      originalPrice: event.otherEntryPrice,

      discountedPrice:
        event.otherDiscountedPrice,

      discountPercentage:
        event.otherDiscountPercentage,
    },

    COUPLE: {
      capacity: event.coupleCapacity ?? 0,

      originalPrice: event.coupleEntryPrice,

      discountedPrice:
        event.coupleDiscountedPrice,

      discountPercentage:
        event.coupleDiscountPercentage,
    },
  };

  // ==================================================
  // STEP 10 - INITIALIZE CHECKOUT AMOUNTS
  // ==================================================

  let originalTicketAmount =
    new Prisma.Decimal(0);

  let ticketAmount =
    new Prisma.Decimal(0);

  let ticketCount = 0;
  let guestCount = 0;

  const ticketBreakdown = [];

  // ==================================================
  // STEP 11 - CALCULATE INDIVIDUAL TICKET AMOUNTS
  // ==================================================

  for (const ticket of tickets) {
    const quantity = Number(ticket.quantity);

    const pricing =
      ticketPricing[ticket.ticketType];

    const capacity = pricing.capacity;

    const alreadyBooked =
      bookedCapacity[ticket.ticketType];

    const availableCapacity = Math.max(
      0,
      capacity - alreadyBooked,
    );

    if (capacity <= 0) {
      throw new Error(
        `${ticket.ticketType} tickets are not available`,
      );
    }

    if (quantity > availableCapacity) {
      throw new Error(
        `Only ${availableCapacity} ${ticket.ticketType} ticket(s) available`,
      );
    }

    // Do not treat missing prices as free tickets

    if (pricing.originalPrice === null) {
      throw new Error(
        `Price is not configured for ${ticket.ticketType} tickets`,
      );
    }

    const originalPrice =
      pricing.originalPrice;

    const discountPercentage =
      pricing.discountPercentage ??
      new Prisma.Decimal(0);

    if (
      originalPrice.lt(0) ||
      discountPercentage.lt(0) ||
      discountPercentage.gt(100)
    ) {
      throw new Error(
        `Invalid pricing for ${ticket.ticketType} tickets`,
      );
    }

    // Use saved discounted price first.
    // Otherwise calculate from discount percentage.

    const finalPrice = (
      pricing.discountedPrice ??
      originalPrice.minus(
        originalPrice
          .mul(discountPercentage)
          .div(100),
      )
    ).toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP,
    );

    if (
      finalPrice.lt(0) ||
      finalPrice.gt(originalPrice)
    ) {
      throw new Error(
        `Invalid discounted price for ${ticket.ticketType} tickets`,
      );
    }

    // Same calculation as your old service

    const originalAmount =
      originalPrice.mul(quantity);

    const amount =
      finalPrice.mul(quantity);

    const ticketDiscount =
      originalAmount.minus(amount);

    originalTicketAmount =
      originalTicketAmount.plus(originalAmount);

    ticketAmount =
      ticketAmount.plus(amount);

    ticketCount += quantity;

    const guests =
      ticket.ticketType === "COUPLE"
        ? quantity * 2
        : quantity;

    guestCount += guests;

    ticketBreakdown.push({
      ticketType: ticket.ticketType,

      quantity,

      guestCount: guests,

      capacity,

      bookedTickets: alreadyBooked,

      availableTickets: availableCapacity,

      discountPercentage:
        discountPercentage.toFixed(2),

      originalUnitPrice:
        originalPrice.toFixed(2),

      unitPrice:
        finalPrice.toFixed(2),

      originalAmount:
        originalAmount.toFixed(2),

      discountAmount:
        ticketDiscount.toFixed(2),

      amount:
        amount.toFixed(2),
    });
  }

  // ==================================================
  // STEP 12 - CALCULATE TICKET DISCOUNT
  // ==================================================

  const discountAmount =
    originalTicketAmount.minus(ticketAmount);

  // ==================================================
  // STEP 13 - CALCULATE SUBTOTAL
  // ==================================================

  // Platform fee charged once per checkout,
  // same as your old service.

  const subtotal = ticketAmount
    .plus(platformFee)
    .toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP,
    );

  // ==================================================
  // STEP 14 - CALCULATE GST
  // ==================================================

  const gstAmount = subtotal
    .mul(gstPercentage)
    .div(100)
    .toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP,
    );

  // ==================================================
  // STEP 15 - TOTAL BEFORE COUPON
  // ==================================================

  const totalBeforeCoupon =
    subtotal.plus(gstAmount);

  // ==================================================
  // STEP 16 - COUPON DISCOUNT
  // ==================================================

  // Temporary coupon logic.
  // Enable only for controlled development testing.

  const normalizedCouponCode =
    couponCode?.trim() || null;

  if (
    normalizedCouponCode &&
    process.env.ALLOW_TEST_EVENT_COUPON !== "true"
  ) {
    throw new Error("Invalid or unavailable coupon");
  }

  const requestedCouponDiscount =
    normalizedCouponCode
      ? new Prisma.Decimal(100)
      : new Prisma.Decimal(0);

  // Prevent negative checkout amount

  const couponDiscount =
    Prisma.Decimal.min(
      requestedCouponDiscount,
      totalBeforeCoupon,
    );

  // ==================================================
  // STEP 17 - FINAL PAYABLE AMOUNT
  // ==================================================

  const totalAmount = totalBeforeCoupon
    .minus(couponDiscount)
    .toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP,
    );

  // ==================================================
  // STEP 18 - RETURN CHECKOUT RESPONSE
  // ==================================================

  return {
    eventId: event.id,

    eventDateId: eventDate.id,

    reactivationId:
      eventDate.reactivationId,

    title: event.title,

    eventDurationType:
      event.eventDurationType,

    tripType: event.tripType,

    priceType: event.priceType,

    startDateTime:
      eventDate.startDateTime,

    endDateTime:
      eventDate.endDateTime,

    timezone:
      eventDate.timezone,

    currency: "INR",

    ticketCount,

    guestCount,

    maxTicketsPerPerson:
      event.maxTicketsPerPerson,

    ticketBreakdown,

    originalTicketAmount:
      originalTicketAmount.toFixed(2),

    ticketAmount:
      ticketAmount.toFixed(2),

    discountAmount:
      discountAmount.toFixed(2),

    platformFee:
      platformFee.toFixed(2),

    subtotal:
      subtotal.toFixed(2),

    gstPercentage:
      gstPercentage.toFixed(2),

    gstAmount:
      gstAmount.toFixed(2),

    totalBeforeCoupon:
      totalBeforeCoupon.toFixed(2),

    couponCode:
      normalizedCouponCode,

    couponDiscount:
      couponDiscount.toFixed(2),

    totalSavings:
      discountAmount
        .plus(couponDiscount)
        .toFixed(2),

    totalAmount:
      totalAmount.toFixed(2),
  };
};

// ======================================================
// CALCULATE EVENT CHECKOUT SERVICE
// ======================================================
// Used by the existing user checkout controller.
//
// POST /api/user/events/:eventId/checkout-calculate
//
// Read-only transaction.
// Does not create booking, payment or ticket records.
// ======================================================

const guestTicketType = (gender: string | null) => {
  switch (gender?.trim().toUpperCase()) {
    case "TRANS_MAN": return "MEN";
    case "TRANS_WOMAN": return "WOMEN";
    case "PREFER_NOT_TO_SAY": return "OTHER";
  }
  const normalized = normalizeUserEventGender(gender);
  return normalized === "MAN" ? "MEN" : normalized === "WOMAN" ? "WOMEN" : normalized;
};

export const prepareCheckoutGuests = (
  user: { full_name: string | null; gender: string | null } | null,
  tickets: CheckoutTicket[],
) => {
  if (!user?.full_name?.trim()) throw new Error("Complete your profile name before booking");

  return tickets.flatMap(({ ticketType, quantity, guests }) => {
    const size = ticketType === "COUPLE" ? 2 : 1;
    const attendees = guests.map((guest, index) => {
      const type = guestTicketType(guest.gender);
      if (!type || (size === 1 && type !== ticketType)) {
        throw new Error(`Invalid gender for ${ticketType} guest ${index + 1}`);
      }
      return { ...guest, isPrimaryGuest: false };
    });

    // Validation reserves exactly one seat across all ticket types for the buyer.
    if (attendees.length < quantity * size) {
      if (size === 1 && guestTicketType(user.gender) !== ticketType) {
        throw new Error("Reserve your own seat under the ticket type matching your profile gender");
      }
      attendees.unshift({
        fullName: user.full_name!.trim(),
        gender: user.gender ?? "",
        isPrimaryGuest: true,
      });
    }

    return Array.from({ length: quantity }, (_, index) => ({
      ticketType,
      guests: attendees.slice(index * size, (index + 1) * size),
    }));
  });
};

export const calculateEventCheckout = async (
  eventId: string,
  eventDateId: string,
  userId: string,
  tickets: CheckoutTicket[],
  couponCode?: string,
) => {
  await expireUnpaidEventBookings(eventDateId);
  return prisma.$transaction(
    async (tx) => {
      const checkout = await calculateEventCheckoutWithTx(
        tx,
        eventId,
        eventDateId,
        userId,
        tickets.map(({ ticketType, quantity }) => ({ ticketType, quantity })),
        couponCode,
      );
      if (checkout.guestCount === 1) return checkout;
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { full_name: true, gender: true },
      });
      const ticketGuests = prepareCheckoutGuests(user, tickets);
      return { ...checkout, ticketGuests };
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,

      maxWait: 5000,

      timeout: 15000,
    },
  );
};

async function getRetryPaymentDates(userId: string | null, dateIds: string[], now: Date) {
  const dates = new Set<string>();
  if (!userId || !dateIds.length) return dates;

  const bookings = await prisma.eventBooking.findMany({
    where: {
      userId, eventDateId: { in: dateIds },
      status: { in: ["PENDING", "PAYMENT_PENDING"] },
      paymentStatus: { in: ["UNPAID", "PROCESSING"] },
      cancelledAt: null, expiredAt: null,
      createdAt: { gt: new Date(now.getTime() - eventPaymentWindowMs) },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      event: { status: "PUBLISHED", isDeleted: false, deletedAt: null },
      eventDate: {
        status: "SCHEDULED", isBookingEnabled: true, startDateTime: { gt: now },
        AND: [
          { OR: [{ bookingOpensAt: null }, { bookingOpensAt: { lte: now } }] },
          { OR: [{ bookingClosesAt: null }, { bookingClosesAt: { gt: now } }] },
          { OR: [{ reactivationId: null }, { reactivation: { status: "PUBLISHED" } }] },
        ],
      },
    },
    select: { id: true, eventDateId: true, paymentId: true, totalAmount: true },
  });
  if (!bookings.length) return dates;

  // Match resume's linked payment, or the newest attempt for legacy bookings.
  const byId = new Map(bookings.map(booking => [booking.id, booking]));
  const payments = await prisma.payment.findMany({
    where: { userId, purpose: "EVENT_BOOKING", referenceId: { in: [...byId.keys()] } },
    orderBy: { created_at: "desc" },
    select: { id: true, referenceId: true, status: true, payment_id: true, amount: true },
  });
  for (const payment of payments) {
    if (!payment.referenceId) continue;
    const booking = byId.get(payment.referenceId);
    if (!booking || (booking.paymentId && booking.paymentId !== payment.id)) continue;
    byId.delete(booking.id);
    if (payment.status === "PENDING" && payment.payment_id?.startsWith("order_") &&
        payment.amount.gt(0) && payment.amount.equals(booking.totalAmount)) {
      dates.add(booking.eventDateId);
    }
  }
  return dates;
}
