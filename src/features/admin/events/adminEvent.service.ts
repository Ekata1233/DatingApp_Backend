import { OrganizerAttentionType, Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import { GetAllAdminEventsQuery, ReviewAdminEventInput } from "./adminEvent.validation";
import { createEventRejectionAttentionService, resolveEventAttentionService } from "../../event-partner/organizer-management/organizer-attention/organizerAttention.service";
import { buildEventStatusFilter, resolveEffectiveDateStatus, resolveEventDisplayStatus } from "../../event-partner/events/event.status.helper";

export async function setAdminEventTrendingService(eventId: string, isTrending: boolean) {
  return prisma.$transaction(async (tx) => {
    const where = { id: eventId, isDeleted: false, deletedAt: null };
    await tx.event.updateMany({
      where: { ...where, isTrending: !isTrending },
      data: { isTrending, trendingAt: isTrending ? new Date() : null },
    });
    const event = await tx.event.findFirst({
      where,
      select: { id: true, isTrending: true, trendingAt: true },
    });
    return event ? { eventId: event.id, isTrending: event.isTrending, trendingAt: event.trendingAt } : null;
  });
}

// ======================================================
// ADMIN EVENT LIST SELECT
// ======================================================

const adminEventListSelect = {
  id: true,
  isTrending: true,
  trendingAt: true,

  title: true,
  tagline: true,
  visibility: true,

  businessDetailsId: true,
  businessDetails: {
    select: {
      id: true,
      legalName: true,
      brandName: true,
      logoUrl: true,
      verifyId: { select: { city: true } },
    },
  },

  averageRating: true,
  totalReviews: true,
  _count: { select: { likes: true, reports: true } },

  eventDurationType: true,

  tripType: true,

  // Category
  category: {
    select: {
      id: true,
      label: true,
      value: true,
      icon: true,
    },
  },

  // Host
  hostId: true,

  host: {
    select: {
      id: true,
      fullName: true,
      photoUrl: true,
    },
  },

  hosts: {
    where: { status: "ACTIVE", removedAt: null },
    orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
    select: {
      hostId: true,
      assignedAt: true,
      host: { select: { fullName: true, photoUrl: true, status: true } },
    },
  },

  hostPhotoUrl: true,
  hostTitle: true,
  hostSpeciality: true,

  // Single-day venue
  venue: {
    select: {
      venueName: true,
      fullAddress: true,
    },
  },

  organizerVenueId: true,
  organizerVenue: {
    select: { id: true, venueName: true, fullAddress: true, venueType: true, venueCapacity: true },
  },

  // All event dates
  dates: {
    select: {
      id: true,
      startDateTime: true,
      endDateTime: true,
      timezone: true,
      isPrimary: true,
      isMoreDate: true,
      status: true,
      gateOpensAt: true,
      totalGuestCapacity: true,
      bookingOpensAt: true,
      bookingClosesAt: true,
      isBookingEnabled: true,
      cancelledAt: true,
      cancellationReason: true,
      reactivationId: true,
    },

    orderBy: {
      startDateTime: "asc",
    },
  },

  // Multi-day trip details
  tripDetails: {
    select: {
      totalDays: true,

      pickupCity: true,
      pickupPoint: true,
      exactPickupSpot: true,

      destinationPlace: true,
      destinationArea: true,

      days: {
        select: {
          dayNumber: true,
          headline: true,
        },

        orderBy: {
          dayNumber: "asc",
        },
      },
    },
  },

  // Pricing type
  priceType: true,

  // Capacity
  totalCapacity: true,
  menCapacity: true,
  womenCapacity: true,
  otherCapacity: true,
  coupleCapacity: true,

  // Original prices
  menEntryPrice: true,
  womenEntryPrice: true,
  otherEntryPrice: true,
  coupleEntryPrice: true,

  // Discount percentages
  menDiscountPercentage: true,
  womenDiscountPercentage: true,
  otherDiscountPercentage: true,
  coupleDiscountPercentage: true,

  // Final discounted prices
  menDiscountedPrice: true,
  womenDiscountedPrice: true,
  otherDiscountedPrice: true,
  coupleDiscountedPrice: true,

  // Event status
  status: true,
  eventReactiveStatus: true,
  cancelledAt: true,
  cancellationReason: true,

  submittedAt: true,
  approvedAt: true,
  publishedAt: true,
  rejectionReason: true,

  createdAt: true,
  updatedAt: true,

} satisfies Prisma.EventSelect;

// ======================================================
// GET ALL EVENTS FOR ADMIN
// ======================================================

export const getAllAdminEventsService = async (
  query: GetAllAdminEventsQuery
) => {
  const {
  page,
  limit,
  status,
  eventDateStatus,
  eventDurationType,
} = query;

const skip = (page - 1) * limit;

// ======================================================
// COMMON EVENT FILTERS
// ======================================================

const where: Prisma.EventWhereInput = {
  isDeleted: false,

  deletedAt: null,

  // SINGLE DAY / MULTI DAY

  ...(eventDurationType
    ? {
        eventDurationType,
      }
    : {}),

  // EVENT STATUS AND EVENT DATE STATUS

  ...buildEventStatusFilter(
    status,
    eventDateStatus,
  ),
};

  const [events, total] = await prisma.$transaction([
    prisma.event.findMany({
      where,

      select: adminEventListSelect,

      orderBy: [
        {
          createdAt: "desc",
        },
        {
          id: "desc",
        },
      ],

      skip,
      take: limit,
    }),

    prisma.event.count({
      where,
    }),
  ]);

  const bookings = events.length
    ? await prisma.eventBooking.findMany({
        where: {
          eventId: { in: events.map((event) => event.id) },
          status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED", "COMPLETED", "ATTENDED"] },
        },
        select: {
          eventId: true,
          tickets: {
            where: {
              status: { in: ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "ATTENDED", "NO_SHOW"] },
            },
            select: { ticketType: true },
          },
        },
      })
    : [];

  const ticketCounts = new Map<string, { men: number; women: number; total: number }>();
  for (const booking of bookings) {
    const counts = ticketCounts.get(booking.eventId) ?? { men: 0, women: 0, total: 0 };
    counts.total += booking.tickets.length;
    for (const ticket of booking.tickets) {
      if (ticket.ticketType === "MEN") counts.men++;
      if (ticket.ticketType === "WOMEN") counts.women++;
    }
    ticketCounts.set(booking.eventId, counts);
  }

  // Format response
const items = events.map((event) => {
  const business = event.businessDetails;

  // ==========================================
  // RESOLVE EFFECTIVE EVENT DATE STATUS
  // ==========================================

  const effectiveDateStatus =
    resolveEffectiveDateStatus(event.dates);

  // ==========================================
  // RESOLVE DISPLAY STATUS
  // ==========================================

  const displayStatus =
    resolveEventDisplayStatus(
      event.status,
      event.dates,
    );

  // ==========================================
  // SELECT MATCHING EVENT DATE
  // ==========================================

  const matchingDates = event.dates.filter(
    (date) =>
      date.status === effectiveDateStatus,
  );

  const primaryDate =
    matchingDates.find(
      (date) => date.isPrimary,
    ) ??
    matchingDates[0] ??
    event.dates.find(
      (date) => date.isPrimary,
    ) ??
    event.dates[0] ??
    null;

    return {
      eventId: event.id,
      isTrending: event.isTrending,
      trendingAt: event.trendingAt,

      title: event.title,
      tagline: event.tagline,
      visibility: event.visibility,
      businessDetailsId: event.businessDetailsId,
      organizer: business
        ? {
            id: business.id,
            legalName: business.legalName,
            brandName: business.brandName,
            logoUrl: business.logoUrl,
            city: business.verifyId?.city ?? null,
          }
        : null,
      ticketsBooked: ticketCounts.get(event.id) ?? { men: 0, women: 0, total: 0 },
      averageRating: Number(event.averageRating),
      totalReviews: event.totalReviews,
      totalLikes: event._count.likes,
      totalReports: event._count.reports,

      eventDurationType: event.eventDurationType,

      tripType: event.tripType,

      category: event.category,

      // Host details
      hostId: event.hostId,
      host: event.host
        ? {
            id: event.host.id,
            fullName: event.host.fullName,
            photoUrl: event.hostPhotoUrl ?? event.host.photoUrl,
            title: event.hostTitle,
            speciality: event.hostSpeciality,
          }
        : null,
      assignedHosts: event.hosts,

      // Single-day venue
      organizerVenueId: event.organizerVenueId,
      organizerVenue: event.organizerVenue,
      venueName: event.venue?.venueName ?? event.organizerVenue?.venueName ?? null,

      fullAddress: event.venue?.fullAddress ?? event.organizerVenue?.fullAddress ?? null,

      // Multi-day destination
      destinationPlace:
        event.tripDetails?.destinationPlace ?? null,

      destinationArea:
        event.tripDetails?.destinationArea ?? null,

      pickupCity:
        event.tripDetails?.pickupCity ?? null,

      pickupPoint:
        event.tripDetails?.pickupPoint ?? null,

      exactPickupSpot:
        event.tripDetails?.exactPickupSpot ?? null,

      // Primary event date
      startDate: primaryDate?.startDateTime ?? null,

      endDate: primaryDate?.endDateTime ?? null,

      timezone: primaryDate?.timezone ?? null,

      // All available event dates
      dates: event.dates.map((date) => ({
        id: date.id,

        startDate: date.startDateTime,

        endDate: date.endDateTime,

        timezone: date.timezone,

        isPrimary: date.isPrimary,

        isMoreDate: date.isMoreDate,

        status: date.status,
        gateOpensAt: date.gateOpensAt,
        totalGuestCapacity: date.totalGuestCapacity,
        bookingOpensAt: date.bookingOpensAt,
        bookingClosesAt: date.bookingClosesAt,
        isBookingEnabled: date.isBookingEnabled,
        cancelledAt: date.cancelledAt,
        cancellationReason: date.cancellationReason,
        reactivationId: date.reactivationId,
      })),

      // Multi-day itinerary
      totalDays:
        event.eventDurationType === "SINGLE_DAY"
          ? 1
          : event.tripDetails?.totalDays ?? null,

      tripDays: event.tripDetails?.days ?? [],

      // Pricing
      priceType: event.priceType,

      // Capacity
      totalCapacity: event.totalCapacity,

      menCapacity: event.menCapacity,

      womenCapacity: event.womenCapacity,

      otherCapacity: event.otherCapacity,

      coupleCapacity: event.coupleCapacity,

      // Entry prices
      menEntryPrice: event.menEntryPrice,

      womenEntryPrice: event.womenEntryPrice,

      otherEntryPrice: event.otherEntryPrice,

      coupleEntryPrice: event.coupleEntryPrice,

      // Discount percentages
      menDiscountPercentage:
        event.menDiscountPercentage,

      womenDiscountPercentage:
        event.womenDiscountPercentage,

      otherDiscountPercentage:
        event.otherDiscountPercentage,

      coupleDiscountPercentage:
        event.coupleDiscountPercentage,

      // Discounted prices
      menDiscountedPrice: event.menDiscountedPrice,

      womenDiscountedPrice: event.womenDiscountedPrice,

      otherDiscountedPrice: event.otherDiscountedPrice,

      coupleDiscountedPrice: event.coupleDiscountedPrice,

     
// ======================================================
// EVENT STATUS DETAILS
// ======================================================

status: event.status,

eventDateStatus: effectiveDateStatus,

displayStatus,

eventDateStatuses: [
  ...new Set(
    event.dates.map((date) => date.status),
  ),
],

eventReactiveStatus:
  event.eventReactiveStatus,

cancelledAt: event.cancelledAt,

cancellationReason:
  event.cancellationReason,

      submittedAt: event.submittedAt,

      approvedAt: event.approvedAt,

      publishedAt: event.publishedAt,

      rejectionReason: event.rejectionReason,

      createdAt: event.createdAt,

      updatedAt: event.updatedAt,
    };
  });

  return {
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

export class AdminEventServiceError extends Error {
  public readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number = 400
  ) {
    super(message);

    this.name = "AdminEventServiceError";
    this.statusCode = statusCode;
  }
}

// ======================================================
// ADMIN APPROVE / REJECT EVENT
// ======================================================

export const reviewAdminEventService = async (
  eventId: string,
  input: ReviewAdminEventInput
) => {
  return prisma.$transaction(
    async (tx) => {
      // ==========================================
      // STEP 1 - FIND EXISTING EVENT
      // ==========================================

      const existingEvent = await tx.event.findFirst({
        where: {
          id: eventId,
          isDeleted: false,
          deletedAt: null,
        },

        select: {
          id: true,
          title: true,
          status: true,
          submittedAt: true,
          approvedAt: true,
          rejectionReason: true,

          // Organizer business details
          businessDetailsId: true,

          businessDetails: {
            select: {
              id: true,
              partnerId: true,
            },
          },
        },
      });

      // ==========================================
      // STEP 2 - CHECK EVENT EXISTS
      // ==========================================

      if (!existingEvent) {
        throw new AdminEventServiceError(
          "Event not found",
          404
        );
      }

      // ==========================================
      // STEP 3 - PREVENT DUPLICATE APPROVAL
      // ==========================================

      if (existingEvent.status === "APPROVED") {
        throw new AdminEventServiceError(
          "Event is already approved",
          409
        );
      }

      // ==========================================
      // STEP 4 - PREVENT DUPLICATE REJECTION
      // ==========================================

      if (existingEvent.status === "REJECTED") {
        throw new AdminEventServiceError(
          "Event is already rejected. Organizer must resubmit the event before review.",
          409
        );
      }

      // Prevent duplicate under-review status

      if (
        existingEvent.status === "UNDER_REVIEW" &&
        input.status === "UNDER_REVIEW"
      ) {
        throw new AdminEventServiceError(
          "Event is already under review",
          409
        );
      }

      // ==========================================
      // STEP 5 - VALIDATE CURRENT EVENT STATUS
      // ==========================================

      if (
        existingEvent.status !== "SUBMITTED" &&
        existingEvent.status !== "UNDER_REVIEW"
      ) {
        throw new AdminEventServiceError(
          `Event cannot be reviewed while its status is ${existingEvent.status}`,
          409
        );
      }

      // ==========================================
      // STEP 6 - VALIDATE REJECTION REQUIREMENTS
      // ==========================================

      if (input.status === "REJECTED") {
        if (!input.rejectionReason?.trim()) {
          throw new AdminEventServiceError(
            "Rejection reason is required",
            400
          );
        }

        if (!existingEvent.businessDetails) {
          throw new AdminEventServiceError(
            "Event organizer business not found",
            409
          );
        }

        if (!existingEvent.submittedAt) {
          throw new AdminEventServiceError(
            "Event submission timestamp is missing",
            409
          );
        }
      }

      // ==========================================
      // STEP 7 - PREPARE EVENT REVIEW DATA
      // ==========================================

      let updateData: Prisma.EventUpdateManyMutationInput;

      switch (input.status) {
        case "UNDER_REVIEW":
          updateData = {
            status: "UNDER_REVIEW",
            approvedAt: null,
            rejectionReason: null,
          };
          break;

        case "APPROVED":
          updateData = {
            status: "APPROVED",
            approvedAt: new Date(),
            rejectionReason: null,
          };
          break;

        case "REJECTED":
          updateData = {
            status: "REJECTED",
            approvedAt: null,
            rejectionReason: input.rejectionReason?.trim(),
          };
          break;

        default:
          throw new AdminEventServiceError(
            "Invalid event review status",
            400
          );
      }

      // ==========================================
      // STEP 8 - UPDATE EVENT STATUS
      // ==========================================

      const updatedEvent = await tx.event.updateMany({
        where: {
          id: eventId,

          isDeleted: false,
          deletedAt: null,

          status: existingEvent.status,

          submittedAt: existingEvent.submittedAt,
        },

        data: updateData,
      });

      // ==========================================
      // STEP 9 - PREVENT CONCURRENT REVIEW CONFLICTS
      // ==========================================

      if (updatedEvent.count !== 1) {
        throw new AdminEventServiceError(
          "Event status has changed. Please refresh and try again.",
          409
        );
      }

      // ==========================================
      // STEP 10 - CREATE ORGANIZER ATTENTION
      // WHEN EVENT IS REJECTED
      // ==========================================

      if (input.status === "REJECTED") {
        const business = existingEvent.businessDetails;
        const submittedAt = existingEvent.submittedAt;
        const rejectionReason = input.rejectionReason?.trim();

        if (!business || !submittedAt || !rejectionReason) {
          throw new AdminEventServiceError(
            "Required event rejection details are missing",
            409
          );
        }

        const attention =
          await createEventRejectionAttentionService(
            {
              partnerId: business.partnerId,

              businessId: business.id,

              eventId: existingEvent.id,

              eventTitle:
                existingEvent.title || "Untitled event",

              rejectionReason,

              submittedAt,
            },
            tx
          );

        console.log(
          "[ADMIN EVENT REVIEW] Organizer attention created",
          {
            attentionId: attention.id,
            eventId: existingEvent.id,
            businessId: business.id,
            type: attention.type,
            priority: attention.priority,
            status: attention.status,
          }
        );
      }

      // ==========================================
      // STEP 11 - RESOLVE PENDING REJECTION ATTENTION
      // WHEN EVENT IS APPROVED
      // ==========================================

      if (
        input.status === "APPROVED" &&
        existingEvent.businessDetails
      ) {
        const business = existingEvent.businessDetails;

        const resolvedAttention =
          await resolveEventAttentionService(
            {
              partnerId: business.partnerId,

              businessId: business.id,

              eventId: existingEvent.id,

              type:
                OrganizerAttentionType.EVENT_CHANGES_REQUESTED,
            },
            tx
          );

        console.log(
          "[ADMIN EVENT REVIEW] Organizer attention resolved",
          {
            eventId: existingEvent.id,
            resolvedCount:
              resolvedAttention.resolvedCount,
          }
        );
      }

      // ==========================================
      // STEP 12 - RETURN UPDATED EVENT DETAILS
      // ==========================================

      const event = await tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        select: {
          id: true,
          title: true,
          eventDurationType: true,
          tripType: true,
          status: true,
          submittedAt: true,
          approvedAt: true,
          publishedAt: true,
          rejectionReason: true,
          updatedAt: true,
        },
      });

      return event;
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,

      timeout: 30000,
    }
  );
};