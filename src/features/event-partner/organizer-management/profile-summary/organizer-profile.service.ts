import { getBookedSeatsByDate, getSeatCapacity } from "../../events/event.details.helper";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";


export const getPublicOrganizerProfileService = async (
  businessId: string,
  userId?: string,
) => {
  const now = new Date();

  // ==========================================
  // 1. GET ORGANIZER BUSINESS PROFILE
  // ==========================================

  const business = await prisma.businessDetails.findFirst({
    where: {
      id: businessId,
      status: "ACTIVE",
    },

    select: {
      id: true,
      followers: userId
        ? { where: { userId }, select: { userId: true } }
        : false,
      legalName: true,
      tradeName: true,
      brandName: true,

      logoUrl: true,
      coverPhotoUrl: true,
      tagline: true,
      description: true,

      instagramUrl: true,
      website: true,
      hostingSince: true,

      gstNumber: true,
      gstVerificationStatus: true,

      activatedAt: true,
      createdAt: true,

      yourEvents: {
        select: {
          baseCity: true,
          hostingCities: true,

          categories: {
            where: {
              isActive: true,
            },

            select: {
              id: true,
              label: true,
              value: true,
              icon: true,
            },
          },
        },
      },

      verifyId: {
        select: {
          status: true,
        },
      },
    },
  });

  if (!business) {
    throw Object.assign(
      new Error("Organizer profile not found"),
      {
        statusCode: 404,
      },
    );
  }

  // ==========================================
  // 2. COMMON FILTERS
  // ==========================================

  // ==========================================
// 2. COMMON FILTERS
// ==========================================

const tripFilter: Prisma.EventWhereInput = {
  businessDetailsId: businessId,

  eventDurationType: {
    in: ["SINGLE_DAY", "MULTI_DAY"],
  },

  isDeleted: false,
  deletedAt: null,
};

const reviewFilter: Prisma.BusinessReviewWhereInput = {
  businessId,

  status: "PUBLISHED",

  isDeleted: false,
  deletedAt: null,
};

  // ==========================================
  // 3. FETCH ALL PROFILE DATA
  // ==========================================

  const [
    totalTrips,
    ratingSummary,
    travellers,
    upcomingTripDates,
    hosts,
    pastPhotos,
    reviews,
  ] = await Promise.all([

    // ----------------------------------------
    // TOTAL COMPLETED TRIPS
    // TABLE: event_dates
    // ----------------------------------------

    prisma.eventDate.count({
      where: {
        status: "COMPLETED",

        event: tripFilter,
      },
    }),

    // ----------------------------------------
    // RATING AND TOTAL REVIEWS
    // TABLE: business_reviews
    // ----------------------------------------

    prisma.businessReview.aggregate({
      where: reviewFilter,

      _avg: {
        rating: true,
      },

      _count: {
        rating: true,
      },
    }),

    // ----------------------------------------
    // TOTAL UNIQUE TRAVELLERS
    // TABLE: EventBooking
    // ----------------------------------------

    prisma.eventBooking.findMany({
      where: {
        status: "ATTENDED",

        event: tripFilter,
      },

      distinct: ["userId"],

      select: {
        userId: true,
      },
    }),

    // ----------------------------------------
    // UPCOMING TRIPS
    // TABLE: event_dates
    // ----------------------------------------

    prisma.eventDate.findMany({
      where: {
        status: "SCHEDULED",

        startDateTime: {
          gt: now,
        },

        event: {
          ...tripFilter,

          status: "PUBLISHED",
          visibility: "FREE_AND_PREMIUM",
        },
      },

      select: {
        id: true,

        startDateTime: true,
        endDateTime: true,
        timezone: true,

        totalGuestCapacity: true,

        bookingOpensAt: true,
        bookingClosesAt: true,
        isBookingEnabled: true,

        isPrimary: true,
        isMoreDate: true,

        // Ticket inventory for this date

        ticketInventories: {
          select: {
            isActive: true,
            ticketType: true,
            totalCapacity: true,
            reservedQuantity: true,
            bookedQuantity: true,
            guestsPerTicket: true,

            basePrice: true,
            sellingPrice: true,
            discountPercentage: true,
          },
        },

        // Related event

        event: {
          select: {
            id: true,
            title: true,
            tagline: true,

            eventDurationType: true,
            tripType: true,

            priceType: true,
            totalCapacity: true,
            menCapacity: true,
            womenCapacity: true,
            otherCapacity: true,
            coupleCapacity: true,

            isTrending: true,
            waitlistEnabled: true,

            // Men pricing

            menEntryPrice: true,
            menDiscountPercentage: true,
            menDiscountedPrice: true,

            // Women pricing

            womenEntryPrice: true,
            womenDiscountPercentage: true,
            womenDiscountedPrice: true,

            // Other pricing

            otherEntryPrice: true,
            otherDiscountPercentage: true,
            otherDiscountedPrice: true,

            // Couple pricing

            coupleEntryPrice: true,
            coupleDiscountPercentage: true,
            coupleDiscountedPrice: true,

            included: true,

            // Event cover photo

            photos: {
              where: {
                photoType: "EVENT",
              },

              select: {
                id: true,
                photoUrl: true,
                photoType: true,
                sortOrder: true,
              },

              orderBy: {
                sortOrder: "asc",
              },

              take: 1,
            },

            // Trip details

            tripDetails: {
              select: {
                totalDays: true,

                travelBy: true,

                pickupCity: true,
                pickupPoint: true,

                destinationPlace: true,
                destinationArea: true,

                dropCity: true,
                dropPoint: true,

                journeyThere: true,
                journeyBack: true,
              },
            },
          },
        },
      },

      orderBy: {
        startDateTime: "asc",
      },

      take: 10,
    }),

    // ----------------------------------------
    // MEET THE TEAM
    // TABLE: hosts
    // ----------------------------------------

    prisma.host.findMany({
      where: {
        businessId,

        status: "ACTIVE",

        onboardingCompleted: true,
      },

      select: {
        id: true,
        fullName: true,
        photoUrl: true,
        languages: true,
        joinedAt: true,
      },

      orderBy: [
        {
          joinedAt: "asc",
        },
        {
          createdAt: "asc",
        },
      ],

      take: 10,
    }),

    // ----------------------------------------
    // PAST TRIP PHOTOS
    // TABLE: event_photos
    // ----------------------------------------

    prisma.eventPhoto.findMany({
      where: {
        photoType: {
          in: ["EVENT", "HIGHLIGHT"],
        },

        event: {
          ...tripFilter,

          visibility: "FREE_AND_PREMIUM",

          dates: {
            some: {
              status: "COMPLETED",
            },
          },
        },
      },

      select: {
        id: true,
        eventId: true,
        photoUrl: true,
        photoType: true,
        sortOrder: true,
        createdAt: true,

        event: {
          select: {
            id: true,
            title: true,
          },
        },
      },

      orderBy: [
        {
          createdAt: "desc",
        },
        {
          sortOrder: "asc",
        },
      ],

      take: 12,
    }),

    // ----------------------------------------
    // CUSTOMER REVIEWS
    // TABLE: business_reviews
    // ----------------------------------------

    prisma.businessReview.findMany({
      where: reviewFilter,

      select: {
        id: true,

        eventId: true,
        eventDateId: true,

        rating: true,
        comment: true,
        photos: true,

        isVerifiedGuest: true,
        isAnonymous: true,

        reply: true,
        repliedAt: true,

        createdAt: true,

        user: {
          select: {
            id: true,
            full_name: true,
            photos: {
              where: { is_primary: true },
              select: { media_url: true },
              take: 1,
            },
          },
        },

        event: {
          select: {
            id: true,
            title: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 10,
    }),
  ]);

  // ==========================================
  // 4. CALCULATE YEARS ON WELVORS
  // ==========================================

  const joinedAt = business.activatedAt;

  let yearsOnWelvors = 0;

  if (joinedAt) {
    yearsOnWelvors =
      now.getUTCFullYear() -
      joinedAt.getUTCFullYear();

    const anniversary = new Date(joinedAt);

    anniversary.setUTCFullYear(
      now.getUTCFullYear(),
    );

    if (now < anniversary) {
      yearsOnWelvors--;
    }

    yearsOnWelvors = Math.max(
      0,
      yearsOnWelvors,
    );
  }

  // ==========================================
  // 5. FORMAT UPCOMING TRIPS
  // ==========================================

  const bookedSeats = await getBookedSeatsByDate(upcomingTripDates.map(date => date.id));

  const upcomingTrips = upcomingTripDates.map(
    (date) => {
      const event = date.event;

      const trip = event.tripDetails;

      const inventories = date.ticketInventories.filter(item => item.isActive);

      // --------------------------------------
      // CAPACITY AND AVAILABLE SPOTS
      // --------------------------------------

      const { totalCapacity, ticketCapacities } = getSeatCapacity(
        event, date, date.ticketInventories,
      );
      const totalBookedSeats = bookedSeats.get(date.id) ?? 0;
      const totalRemainingSeats = Math.max(totalCapacity - totalBookedSeats, 0);

      const bookedTickets = inventories.length
        ? inventories.reduce(
            (total, item) =>
              total + item.bookedQuantity,
            0,
          )
        : null;

      const bookedGuests = totalBookedSeats;

      const reservedGuests = inventories.length
        ? inventories.reduce(
            (total, item) =>
              total +
              item.reservedQuantity *
                item.guestsPerTicket,
            0,
          )
        : null;

      const inventoryAvailableGuests =
        inventories.reduce(
          (total, item) =>
            total +
            Math.max(
              0,
              item.totalCapacity -
                item.bookedQuantity -
                item.reservedQuantity,
            ) *
              item.guestsPerTicket,
          0,
        );

      const unreservedSeats = Math.max(totalRemainingSeats - (reservedGuests ?? 0), 0);
      const availableSpots = date.ticketInventories.length
        ? Math.min(inventoryAvailableGuests, unreservedSeats)
        : unreservedSeats;

      const isSoldOut = availableSpots === 0;

      const isBookingOpen =
        date.isBookingEnabled &&
        (
          !date.bookingOpensAt ||
          date.bookingOpensAt <= now
        ) &&
        (
          !date.bookingClosesAt ||
          date.bookingClosesAt > now
        );

      // --------------------------------------
      // EVENT PRICING
      // --------------------------------------

      const eventPricing =
        event.priceType === "PER_COUPLE"
          ? [
              {
                ticketType: "COUPLE",

                basePrice:
                  event.coupleEntryPrice,

                sellingPrice:
                  event.coupleDiscountedPrice,

                discountPercentage:
                  event.coupleDiscountPercentage,
              },
            ]
          : [
              {
                ticketType: "MEN",

                basePrice:
                  event.menEntryPrice,

                sellingPrice:
                  event.menDiscountedPrice,

                discountPercentage:
                  event.menDiscountPercentage,
              },

              {
                ticketType: "WOMEN",

                basePrice:
                  event.womenEntryPrice,

                sellingPrice:
                  event.womenDiscountedPrice,

                discountPercentage:
                  event.womenDiscountPercentage,
              },

              {
                ticketType: "OTHER",

                basePrice:
                  event.otherEntryPrice,

                sellingPrice:
                  event.otherDiscountedPrice,

                discountPercentage:
                  event.otherDiscountPercentage,
              },
            ];

      // Prefer checkout prices, falling back to inventory for unconfigured types.
      const options = eventPricing.flatMap(item => {
        const config = ticketCapacities.find(c => c.ticketType === item.ticketType);
        const inventory = inventories.find(i => i.ticketType === item.ticketType);
        if (!config || (!config.isAllowed && !inventory) || config.capacity <= 0) return [];

        const source = item.basePrice == null ? inventory : item;
        if (source?.basePrice == null) return [];
        // An empty inventory price must not undercut a configured event price.
        if (item.basePrice == null && source.basePrice.isZero()) return [];
        const original = source.basePrice;
        const percentage = new Prisma.Decimal(source.discountPercentage ?? 0);
        const price = (source.sellingPrice ?? original.minus(original.mul(percentage).div(100)))
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        const available = !inventory ||
          inventory.totalCapacity > inventory.bookedQuantity + inventory.reservedQuantity;

        return [{
          ticketType: item.ticketType,
          originalPrice: original.toNumber(),
          discountedPrice: price.toNumber(),
          discountPercentage: percentage.toNumber(),
          available,
        }];
      });
      const startingPrice = options.sort((a, b) =>
        Number(b.available) - Number(a.available) ||
        Number(a.discountedPrice === 0) - Number(b.discountedPrice === 0) ||
        a.discountedPrice - b.discountedPrice
      )[0];

      // --------------------------------------
      // TRIP DURATION
      // --------------------------------------

      const totalDays =
        trip?.totalDays ?? null;

      const totalNights =
        totalDays === null
          ? null
          : Math.max(0, totalDays - 1);

      // --------------------------------------
      // TRIP RESPONSE
      // --------------------------------------

      return {
        eventId: event.id,

        eventDateId: date.id,

        title: event.title,
        tagline: event.tagline,

        imageUrl:
          event.photos[0]?.photoUrl ?? null,

        eventDurationType:
          event.eventDurationType,

        tripType: event.tripType,

        isTrending: event.isTrending,

        startDateTime: date.startDateTime,
        endDateTime: date.endDateTime,
        timezone: date.timezone,

        isPrimary: date.isPrimary,
        isMoreDate: date.isMoreDate,

        duration: {
          totalDays,
          totalNights,

          label:
            totalDays === null
              ? null
              : `${totalDays}D · ${totalNights}N`,
        },

        journey: {
          pickupCity:
            trip?.pickupCity ?? null,

          pickupPoint:
            trip?.pickupPoint ?? null,

          destination:
            trip?.destinationPlace ?? null,

          destinationArea:
            trip?.destinationArea ?? null,

          dropCity:
            trip?.dropCity ?? null,

          dropPoint:
            trip?.dropPoint ?? null,

          travelBy:
            trip?.travelBy ?? null,

          journeyThere:
            trip?.journeyThere ?? null,

          journeyBack:
            trip?.journeyBack ?? null,
        },

        included: event.included,

        pricing: {
          currency: "INR",

          priceType: event.priceType,

          ticketType:
            startingPrice?.ticketType ?? null,

          originalPrice:
            startingPrice?.originalPrice ?? null,

          discountedPrice:
            startingPrice?.discountedPrice ?? null,

          discountPercentage:
            startingPrice?.discountPercentage ?? 0,

          priceLabel: "Starting from",
        },

        availability: {
          totalCapacity,
          totalRemainingSeats,
          totalBookedSeats,

          bookedTickets,
          bookedGuests,
          reservedGuests,

          availableSpots,

          isSoldOut,
          isBookingOpen,

          waitlistEnabled:
            event.waitlistEnabled,

          badge:
            availableSpots === 0
                ? "Sold out"
                : availableSpots <= 10
                  ? `🔥 ${availableSpots} spots left`
                  : null,
        },
      };
    },
  );

  // ==========================================
  // 6. VERIFIED BY WELVORS
  // ==========================================

  const isBusinessVerified =
    business.gstVerificationStatus ===
    "VERIFIED";

  const isKycVerified =
    business.verifyId?.status === "VERIFIED";

  const verificationBadges: {
    type: string;
    icon: string;
    title: string;
    description: string;
    isVerified: boolean;
  }[] = [];

  if (isBusinessVerified) {
    verificationBadges.push({
      type: "REGISTERED_BUSINESS",

      icon: "🏢",

      title: "Registered business",

      description: business.gstNumber
        ? `GST ${business.gstNumber}`
        : "Business GST verified",

      isVerified: true,
    });
  }

  if (isKycVerified) {
    verificationBadges.push({
      type: "KYC_VERIFIED",

      icon: "🪪",

      title: "KYC done",

      description: "Owner ID verified",

      isVerified: true,
    });
  }

  // ==========================================
  // 7. FORMAT TEAM FROM HOST TABLE
  // ==========================================

  const team = hosts.map((host) => ({
    id: host.id,

    fullName: host.fullName,

    photoUrl: host.photoUrl,

    languages: host.languages,

    designation: "Host",

    joinedAt: host.joinedAt,
  }));

  // ==========================================
  // 8. FORMAT PAST TRIP PHOTOS
  // ==========================================

  const pastTripPhotos = pastPhotos.map(
    (photo) => ({
      id: photo.id,

      eventId: photo.eventId,

      eventTitle: photo.event.title,

      imageUrl: photo.photoUrl,

      photoType: photo.photoType,

      sortOrder: photo.sortOrder,
    }),
  );

  // ==========================================
  // 9. FORMAT BUSINESS REVIEWS
  // ==========================================

  const formattedReviews = reviews.map(
    (review) => ({
      id: review.id,

      eventId: review.eventId,

      eventDateId: review.eventDateId,

      eventTitle: review.event.title,

      user: {
        id: review.isAnonymous
          ? null
          : review.user.id,

        name: review.isAnonymous
          ? "Anonymous traveller"
          : review.user.full_name,

        photoUrl: review.isAnonymous
          ? null
          : review.user.photos[0]?.media_url ?? null,
      },

      rating: review.rating,

      comment: review.comment,

      photos: review.photos,

      isVerifiedGuest:
        review.isVerifiedGuest,

      isAnonymous: review.isAnonymous,

      reply: review.reply,

      repliedAt: review.repliedAt,

      createdAt: review.createdAt,
    }),
  );

  // ==========================================
  // 10. FINAL RESPONSE
  // ==========================================

  const isFollowing = Boolean(business.followers?.length);

  return {
    profile: {
      businessId: business.id,

      name:
        business.brandName ??
        business.tradeName ??
        business.legalName,

      logoUrl: business.logoUrl,

      coverPhotoUrl: business.coverPhotoUrl,

      tagline: business.tagline,

      description: business.description,

      isVerified:
        isBusinessVerified &&
        isKycVerified,

      hostingSince: business.hostingSince,

      baseCity:
        business.yourEvents?.baseCity ?? null,

      hostingCities:
        business.yourEvents?.hostingCities ??
        [],

      categories:
        business.yourEvents?.categories ??
        [],

      instagramUrl: business.instagramUrl,

      website: "https://welvors.com/",
    },

    actions: {
      isAuthenticated: Boolean(userId),

      isFollowing,

      canFollow: Boolean(userId) && !isFollowing,

      canMessage: false,

      requiresLogin: !userId,
    },

    statistics: {
      totalTrips,

      averageRating: Number(
        (
          ratingSummary._avg.rating ?? 0
        ).toFixed(1),
      ),

      totalReviews:
        ratingSummary._count.rating,

      totalTravellers: travellers.length,

      yearsOnWelvors,
    },

    verifications: verificationBadges,

    upcomingTrips,

    team,

    pastTripPhotos,

    reviews: formattedReviews,
  };
};

