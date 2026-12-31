import { Prisma } from "@prisma/client";
import { notifyEventPublished } from "./event.published.notification";

import {
  SaveEventInput,
  GetEventsQuery,
  EventFormat,
  EventServiceError,
  CancelEventInput,
} from "./event.types";

import { syncPublishedReactivationLifecycle } from "./event.reactivation.lifecycle";

import { prepareEventPricing } from "./event.pricing";

import {
  eventDetailsInclude,
  findOwnedEvent,
  saveEventRelations,
} from "./event.repository";
import { prisma } from "../../../prisma/prismaClient";
import {
  enrichEventDetails,
  getEventLikesSummary,
} from "./event.details.helper";
import {
  calculateEventPayout,
  getPayoutRates,
  payoutBookingSelect,
  payoutBookingWhere,
} from "./payout/eventPayout.service";
import { EventPayoutServiceError } from "./payout/eventPayout.types";
import { buildEventStatusFilter, resolveEffectiveDateStatus, resolveEventDisplayStatus } from "./event.status.helper";

// Identify event format
const getEventFormat = (
  eventDurationType: string | null | undefined,
  tripType: string | null | undefined,
): EventFormat => {
  if (eventDurationType === "SINGLE_DAY") {
    if (tripType !== null && tripType !== undefined) {
      throw new EventServiceError(
        "tripType is not allowed for SINGLE_DAY events",
      );
    }

    return "SINGLE_DAY";
  }

  if (eventDurationType === "MULTI_DAY") {
    if (tripType === "GROUP_TRIP") {
      return "GROUP_TRIP";
    }

    if (tripType === "COUPLES_TRIP") {
      return "COUPLES_TRIP";
    }

    throw new EventServiceError("tripType is required for MULTI_DAY events");
  }

  throw new EventServiceError(
    "eventDurationType must be SINGLE_DAY or MULTI_DAY",
  );
};

// Validate category
const validateCategory = async (
  tx: Prisma.TransactionClient,
  categoryId: string,
  eventDurationType: string,
) => {
  const category = await tx.eventCategory.findFirst({
    where: {
      id: categoryId,
      isActive: true,
    },
  });

  if (!category) {
    throw new EventServiceError("Invalid or inactive event category", 400);
  }

  if (
    category.eventDurationType !== eventDurationType &&
    category.eventDurationType !== "BOTH"
  ) {
    throw new EventServiceError(
      "Selected category is not valid for this event duration",
    );
  }

  return category;
};

// Validate host ownership
const validateHost = async (
  tx: Prisma.TransactionClient,
  hostId: string,
  businessId: string,
) => {
  const host = await tx.host.findFirst({
    where: {
      id: hostId,
      businessId: businessId,
      status: { not: "REMOVED" },
    },
    select: {
      id: true,
    },
  });

  if (!host) {
    throw new EventServiceError("Host does not belong to your business", 400);
  }
};

// Pricing field groups
const individualPricingFields = [
  "menCapacity",
  "womenCapacity",
  "otherCapacity",
  "menEntryPrice",
  "womenEntryPrice",
  "otherEntryPrice",
  "menDiscountPercentage",
  "womenDiscountPercentage",
  "otherDiscountPercentage",
] as const;

const couplePricingFields = [
  "coupleCapacity",
  "coupleEntryPrice",
  "coupleDiscountPercentage",
] as const;

// Validate fields based on event type
// Validate fields based on event type
const validateEventFields = (
  format: EventFormat,
  input: SaveEventInput,
) => {
 if (format === "SINGLE_DAY") {
  // Allow only pickupCity inside tripDetails
  // for SINGLE_DAY events.

  if (input.tripDetails != null) {
    const allowedFields = ["pickupCity"];

    const invalidFields = Object.keys(
      input.tripDetails,
    ).filter(
      (field) => !allowedFields.includes(field),
    );

    if (invalidFields.length > 0) {
      throw new EventServiceError(
        `Only pickupCity is allowed inside tripDetails for SINGLE_DAY events. Invalid fields: ${invalidFields.join(", ")}`,
        400,
      );
    }

    const pickupCity = input.tripDetails.pickupCity;

    if (
      pickupCity !== undefined &&
      pickupCity !== null &&
      typeof pickupCity !== "string"
    ) {
      throw new EventServiceError(
        "pickupCity must be a string",
        400,
      );
    }
  }
} else {
    if (input.venue != null) {
      throw new EventServiceError(
        "Event venue is not allowed for MULTI_DAY events",
      );
    }

    if (input.experience?.length) {
      throw new EventServiceError(
        "Event experience is not allowed for MULTI_DAY events",
      );
    }

    if (
      input.highlightsCaption != null ||
      input.experienceSubtitle != null
    ) {
      throw new EventServiceError(
        "Single-day highlight and experience fields are not allowed",
      );
    }

    if (
      input.photos?.some(
        (photo) => photo.photoType === "HIGHLIGHT",
      )
    ) {
      throw new EventServiceError(
        "HIGHLIGHT photos are not allowed for MULTI_DAY events",
      );
    }
  }

  // Pricing validation
  if (format === "COUPLES_TRIP") {
    // Removed mandatory PER_COUPLE pricing validation

    for (const field of individualPricingFields) {
      if (input[field] != null) {
        throw new EventServiceError(
          `${field} is not allowed for COUPLES_TRIP`,
        );
      }
    }
  } else {
    if (input.priceType && input.priceType !== "PER_PERSON") {
      throw new EventServiceError(
        "This event requires PER_PERSON pricing",
      );
    }

    for (const field of couplePricingFields) {
      if (input[field] != null) {
        throw new EventServiceError(
          `${field} is only allowed for COUPLES_TRIP`,
        );
      }
    }
  }
};

// Prevent duplicate collection sort orders
const validateUniqueValues = (
  values: Array<string | number>,
  message: string,
) => {
  if (new Set(values).size !== values.length) {
    throw new EventServiceError(message);
  }
};

// Validate supplied nested collections
const validateCollections = (input: SaveEventInput) => {
  if (input.photos) {
    validateUniqueValues(
      input.photos.map((photo) => `${photo.photoType}-${photo.sortOrder}`),
      "Duplicate photo sort order",
    );
  }

  if (input.dates) {
    validateUniqueValues(
      input.dates.map((date) => date.startDateTime.getTime()),
      "Duplicate event start date",
    );

    const primaryCount = input.dates.filter((date) => date.isPrimary).length;

    if (primaryCount > 1) {
      throw new EventServiceError("Only one primary event date is allowed");
    }

    // for (const date of input.dates) {
    //   if (date.startDateTime <= new Date()) {
    //     throw new EventServiceError("Event start date must be in the future");
    //   }
    // }
  }

  if (input.experience) {
    validateUniqueValues(
      input.experience.map((item) => item.sortOrder),
      "Duplicate experience sort order",
    );
  }

  if (input.faqs) {
    validateUniqueValues(
      input.faqs.map((item) => item.sortOrder),
      "Duplicate FAQ sort order",
    );
  }

  if (input.tripDetails) {
    validateUniqueValues(
      (input.tripDetails.places ?? []).map((item) => item.sortOrder),
      "Duplicate trip place sort order",
    );

    validateUniqueValues(
      (input.tripDetails.roomOptions ?? []).map((item) => item.sortOrder),
      "Duplicate room option sort order",
    );

    for (const day of input.tripDetails.days ?? []) {
      validateUniqueValues(
        (day.stops ?? []).map((item) => item.sortOrder),
        `Duplicate stop sort order for day ${day.dayNumber}`,
      );

      validateUniqueValues(
        (day.games ?? []).map((item) => item.sortOrder),
        `Duplicate game sort order for day ${day.dayNumber}`,
      );
    }
  }
};

// ======================================================
// CREATE AND UPDATE EVENT - SINGLE PATCH API
// ======================================================

export const saveEventService = async (
  businessId: string,
  input: SaveEventInput,
) => {
  validateCollections(input);

  return prisma.$transaction(
    async (tx) => {
      const { eventId } = input;

      // Check existing event when updating
      const existingEvent = eventId
        ? await tx.event.findFirst({
            where: {
              id: eventId,
              businessDetailsId: businessId,

              isDeleted: false,
              deletedAt: null,
            },

            include: {
              _count: {
                select: {
                  bookings: true,
                  reviews: true,
                },
              },
            },
          })
        : null;

      if (eventId && !existingEvent) {
        throw new EventServiceError("Event not found", 404);
      }

      // Only editable drafts and rejected events
      if (existingEvent) {
        if (
          existingEvent.status !== "DRAFT" &&
          existingEvent.status !== "REJECTED"
        ) {
          throw new EventServiceError(
            "Only draft or rejected events can be updated",
            409,
          );
        }

        if (
          existingEvent._count.bookings > 0 ||
          existingEvent._count.reviews > 0
        ) {
          throw new EventServiceError(
            "Event has dependent bookings or reviews",
            409,
          );
        }

        // Prevent changing event duration
        if (
          input.eventDurationType !== undefined &&
          existingEvent.eventDurationType &&
          input.eventDurationType !== existingEvent.eventDurationType
        ) {
          throw new EventServiceError("Event duration type cannot be changed");
        }

        // Prevent changing trip type
        if (
          input.tripType !== undefined &&
          input.tripType !== existingEvent.tripType
        ) {
          throw new EventServiceError("Trip type cannot be changed");
        }
      }

      // Merge existing values with incoming values
      const mergedData = {
        ...existingEvent,
        ...input,
      };

      const eventDurationType = mergedData.eventDurationType;

      const tripType = mergedData.tripType ?? null;

      // Identify event format
      const format = getEventFormat(eventDurationType, tripType);

      validateEventFields(format, input);

      // Category validation
      if (mergedData.categoryId) {
        await validateCategory(tx, mergedData.categoryId, eventDurationType!);
      }

      if (input.cancellationPolicyId != null) {
        const policy = await tx.eventCancellationPolicyConfig.findUnique({
          where: { id: input.cancellationPolicyId },
          select: { id: true },
        });
        if (!policy) {
          throw new EventServiceError("Invalid cancellation policy ID");
        }
      }

      // Host validation
      // if (mergedData.hostId) {
      //   await validateHost(tx, mergedData.hostId, businessId);
      // }

      // Age validation
      if (
        mergedData.minAge != null &&
        mergedData.maxAge != null &&
        mergedData.minAge > mergedData.maxAge
      ) {
        throw new EventServiceError("Minimum age cannot exceed maximum age");
      }

      // Calculate capacity and discounted prices
      const pricingData = prepareEventPricing(format, mergedData);

      // If frontend supplies totalCapacity,
      // verify it matches calculated capacity.
      if (
        input.totalCapacity !== undefined &&
        input.totalCapacity !== null &&
        input.totalCapacity !== pricingData.totalCapacity
      ) {
        throw new EventServiceError(
          `Invalid totalCapacity. Expected ${pricingData.totalCapacity}`,
        );
      }

      // Remove API-only and nested fields
      const {
        eventId: ignoredEventId,
        photos,
        dates,
        venue,
        experience,
        tripDetails,
        faqs,
        ...eventData
      } = input;

      const data = {
        ...eventData,
        // A new selection replaces any legacy organizer-entered policy.
        ...(input.cancellationPolicyId !== undefined
          ? { cancellationPolicy: null, cancellationDescription: null }
          : {}),

        ...pricingData,

        eventDurationType: eventDurationType!,

        tripType: format === "SINGLE_DAY" ? null : tripType,
      };

      let savedEventId: string;

      // UPDATE EVENT
      if (existingEvent) {
        const updatedEvent = await tx.event.updateMany({
          where: {
            id: existingEvent.id,
            businessDetailsId: businessId,

            isDeleted: false,
            deletedAt: null,
            status: {
              in: ["DRAFT", "REJECTED"],
            },
          },

          data,
        });

        if (updatedEvent.count !== 1) {
          throw new EventServiceError("Event is no longer editable", 409);
        }

        savedEventId = existingEvent.id;
      } else {
        // CREATE EVENT
        const newEvent = await tx.event.create({
          data: {
            ...data,
            businessDetailsId: businessId,
            status: "DRAFT",
          },
        });

        savedEventId = newEvent.id;
      }

      // Save all nested relations
      await saveEventRelations(tx, savedEventId, input);

      // Return complete saved event
      const event = await tx.event.findUniqueOrThrow({
        where: {
          id: savedEventId,
        },

        include: eventDetailsInclude,
      });

      return {
        isCreated: !existingEvent,
        event,
      };
    },

    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,
      timeout: 30000,
    },
  );
};

// ======================================================
// GET ALL EVENTS
// ======================================================

export const getAllEventsService = async (
  businessId: string,
  query: GetEventsQuery,
) => {
  const {
    page,
    limit,
    eventDurationType,
    tripType,
    categoryId,
    city,
    status,
    eventDateStatus,
    eventReactiveStatus,
    search,
  } = query;

  // ==========================================
  // 1. EVENT FILTERS
  // ==========================================

  const where: Prisma.EventWhereInput = {
    businessDetailsId: businessId,

    isDeleted: false,
    deletedAt: null,

    ...(eventDurationType ? { eventDurationType } : {}),

    ...(tripType ? { tripType } : {}),

    ...(categoryId ? { categoryId } : {}),

    ...(city
      ? {
          tripDetails: {
            is: { pickupCity: { equals: city, mode: "insensitive" } },
          },
        }
      : {}),

  // COMMON EVENT STATUS FILTER

...buildEventStatusFilter(
  status,
  eventDateStatus,
),

    ...(eventReactiveStatus ? { eventReactiveStatus } : {}),

    ...(search
      ? {
          OR: [
            {
              title: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              tagline: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              about: {
                contains: search,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  };

  // ==========================================
  // 2. PAGINATION
  // ==========================================

  const skip = (page - 1) * limit;

  const [events, total] = await prisma.$transaction([
    prisma.event.findMany({
      where,

      skip,
      take: limit,

      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],

      select: {
        id: true,
        title: true,
        totalCapacity: true,
         eventDurationType: true,

        status: true,
venue: {
  select: {
    photoUrl: true,
  },
},

// NEW: Fetch only the first event photo
photos: {
  orderBy: [
    { sortOrder: "asc" },
    { id: "asc" },
  ],
  take: 1,
  select: {
    photoUrl: true,
  },
},

tripDetails: {
  select: {
    pickupCity: true,
  },
},
        dates: {
  orderBy: [
    { startDateTime: "asc" },
    { id: "asc" },
  ],

  select: {
    id: true,
    startDateTime: true,
    endDateTime: true,
    timezone: true,
    status: true,
    reactivationId: true,
    
  },
},
      },
    }),

    prisma.event.count({
      where,
    }),
  ]);
// ==========================================
// SELECT EFFECTIVE EVENT DATE
// ==========================================

const selectedEventDates = new Map(
  events.map((event) => {
    const effectiveDateStatus =
      resolveEffectiveDateStatus(
        event.dates,
      );

    const selectedDate =
      event.dates.find(
        (date) =>
          date.status ===
          effectiveDateStatus,
      ) ??
      event.dates[0] ??
      null;

    return [
      event.id,
      selectedDate,
    ] as const;
  }),
);
  // ==========================================
  // 3. FETCH GLOBAL PAYOUT CONFIGURATION
  // ==========================================

  const globalAmount = await getPayoutRates();

  if (!globalAmount) {
    throw new EventPayoutServiceError(
      503,
      "Global amount configuration not found",
    );
  }

  // ==========================================
  // 4. COLLECT EVENT DATE IDS
  // ==========================================

  const eventDateIds = events.flatMap(
  (event) => {
    const selectedDate =
      selectedEventDates.get(event.id);

    return selectedDate
      ? [selectedDate.id]
      : [];
  },
);

  // ==========================================
  // 5. FETCH ALL ELIGIBLE BOOKINGS
  // ==========================================

  const bookings = eventDateIds.length
    ? await prisma.eventBooking.findMany({
        where: {
          ...payoutBookingWhere,

          eventId: {
            in: events.map((event) => event.id),
          },

          eventDateId: {
            in: eventDateIds,
          },
        },

        select: {
          ...payoutBookingSelect,

          eventId: true,
          eventDateId: true,
        },
      })
    : [];

  // ==========================================
  // 6. GROUP BOOKINGS BY EVENT DATE
  // ==========================================

  const bookingsByEventDate = new Map<string, typeof bookings>();

  for (const booking of bookings) {
    if (!booking.eventDateId) {
      continue;
    }
    const existingBookings = bookingsByEventDate.get(booking.eventDateId) ?? [];
    existingBookings.push(booking);
    bookingsByEventDate.set(booking.eventDateId, existingBookings);
  }

  // ==========================================
  // 7. FORMAT API RESPONSE
  // ==========================================

 const items = events.map((event) => {
  const eventDate =
    selectedEventDates.get(event.id) ??
    null;

  const effectiveDateStatus =
    resolveEffectiveDateStatus(
      event.dates,
    );

  const displayStatus =
    resolveEventDisplayStatus(
      event.status,
      event.dates,
    );

  const timezone =
    eventDate?.timezone || "Asia/Kolkata";
    const startDateTime = eventDate?.startDateTime ?? null;
    const endDateTime = eventDate?.endDateTime ?? null;

    // ========================================
    // GET BOOKINGS FOR SELECTED EVENT DATE
    // ========================================

    const eventBookings = eventDate
      ? (bookingsByEventDate.get(eventDate.id) ?? [])
      : [];

    // ========================================
    // CALCULATE PAYOUT
    // ========================================

    const payout = eventBookings.length
      ? calculateEventPayout(eventBookings, globalAmount).summary
      : null;

   return {
  id: event.id,
  eventDateId: eventDate?.id ?? null,
  title: event.title,

  // NEW: Photo based on event duration type
  photoUrl:
    event.eventDurationType === "MULTI_DAY"
      ? (event.photos[0]?.photoUrl ?? null)
      : (event.venue?.photoUrl ?? null),

  pickupCity: event.tripDetails?.pickupCity ?? null,
  totalCapacity: event.totalCapacity,
      // ======================================
      // NEW FINANCIAL FIELDS
      // ======================================
      totalTicketsSold: payout?.ticketSales?.ticketCount ?? 0,
      ticketSales: payout?.ticketSales?.amount ?? 0,
      netPayout: payout?.youReceive?.amount ?? 0,
      // ======================================
      // EVENT STATUS
      // ======================================
     // ORIGINAL DATABASE STATUS

status: event.status,

// EFFECTIVE EVENT DATE STATUS

eventDateStatus: effectiveDateStatus,

// FINAL DASHBOARD DISPLAY STATUS

displayStatus,

// ALL EVENT DATE STATUSES

eventDateStatuses: event.dates.map(
  (date) => date.status,
),
      // ======================================
      // ORIGINAL DATE AND TIME
      // ======================================
      startDateTime,
      endDateTime,
      // Formatted date
      date: startDateTime
        ? startDateTime.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: timezone,
          })
        : null,

      // Day name
      day: startDateTime
        ? startDateTime.toLocaleDateString("en-IN", {
            weekday: "long",
            timeZone: timezone,
          })
        : null,

      // Start time
      startTime: startDateTime
        ? startDateTime
            .toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
              timeZone: timezone,
            })
            .toUpperCase()
        : null,

      // End time
      endTime: endDateTime
        ? endDateTime
            .toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
              timeZone: timezone,
            })
            .toUpperCase()
        : null,
    };
  });

  // ==========================================
  // 8. FINAL RESPONSE
  // ==========================================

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

// ======================================================
// GET EVENT BY ID
// ======================================================

// ======================================================
// GET ORGANIZER EVENT BY ID
// ======================================================

export const getEventByIdService = async (
  businessId: string,
  eventId: string,
  hostId?: string,
) => {
  // ====================================================
  // STEP 1 - FIND ORGANIZER EVENT
  // ====================================================

  const event = await findOwnedEvent(eventId, businessId, hostId);

  if (!event) {
    throw new EventServiceError("Event not found", 404);
  }

  // ====================================================
  // STEP 2 - FETCH EVENT DETAILS AND LIKES
  // ====================================================

  const [eventDetails, likeSummary] = await Promise.all([
    enrichEventDetails(event),

    getEventLikesSummary(event.id),
  ]);

  // ====================================================
  // STEP 3 - RETURN COMPLETE EVENT DETAILS
  // ====================================================

  return {
    ...eventDetails,

    likeSummary,
  };
};

// ======================================================
// DELETE EVENT - SOFT DELETE
// ======================================================

export const deleteEventService = async (
  businessId: string,
  eventId: string,
) => {
  return prisma.$transaction(
    async (tx) => {
      const event = await tx.event.findFirst({
        where: {
          id: eventId,
          businessDetailsId: businessId,

          isDeleted: false,
          deletedAt: null,
        },

        include: {
          _count: {
            select: {
              bookings: true,
              reviews: true,
            },
          },
        },
      });

      if (!event) {
        throw new EventServiceError("Event not found", 404);
      }

      if (event.status !== "DRAFT" && event.status !== "REJECTED") {
        throw new EventServiceError(
          "Only draft or rejected events can be deleted",
          409,
        );
      }

      if (event._count.bookings > 0 || event._count.reviews > 0) {
        throw new EventServiceError(
          "Cannot delete an event with bookings or reviews",
          409,
        );
      }

      const deletedAt = new Date();

      const result = await tx.event.updateMany({
        where: {
          id: eventId,
          businessDetailsId: businessId,

          isDeleted: false,
          deletedAt: null,
          status: {
            in: ["DRAFT", "REJECTED"],
          },
        },

        data: {
          isDeleted: true,
          deletedAt,
        },
      });

      if (result.count !== 1) {
        throw new EventServiceError(
          "Event is no longer eligible for deletion",
          409,
        );
      }

      return {
        eventId,
        isDeleted: true,
        deletedAt,
      };
    },

    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};

// ======================================================
// PREVIEW AND SUBMIT EVENT
// ======================================================

export const submitEventService = async (
  businessId: string,
  eventId: string,
) => {
  return prisma.$transaction(
    async (tx) => {
      // STEP 1 - Find event and verify ownership
      const existingEvent = await tx.event.findFirst({
        where: {
          id: eventId,
          businessDetailsId: businessId,

          isDeleted: false,
          deletedAt: null,
        },
      });

      if (!existingEvent) {
        throw new EventServiceError("Event not found", 404);
      }

      // STEP 2 - Prevent duplicate submission
      if (existingEvent.status === "SUBMITTED") {
        throw new EventServiceError(
          "Event is already submitted for review",
          409,
        );
      }

      // STEP 3 - Validate event status
      if (
        existingEvent.status !== "DRAFT" &&
        existingEvent.status !== "REJECTED"
      ) {
        throw new EventServiceError(
          "Only draft or rejected events can be submitted",
          409,
        );
      }

      // STEP 4 - Submit event
      const submittedAt = new Date();

      const updatedEvent = await tx.event.updateMany({
        where: {
          id: eventId,
          businessDetailsId: businessId,

          isDeleted: false,
          deletedAt: null,

          status: {
            in: ["DRAFT", "REJECTED"],
          },
        },

        data: {
          status: "SUBMITTED",
          submittedAt,
          rejectionReason: null,
        },
      });

      if (updatedEvent.count !== 1) {
        throw new EventServiceError(
          "Event is no longer available for submission",
          409,
        );
      }

      // STEP 5 - Return submitted event
      const event = await tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        include: eventDetailsInclude,
      });

      return event;
    },

    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,
      timeout: 30000,
    },
  );
};

// ======================================================
// ORGANIZER PUBLISH EVENT
// ======================================================

export const publishEventService = async (
  businessId: string,
  eventId: string,
) => {
  const { visibility, ...publishedEvent } = await prisma.$transaction(
    async (tx) => {
      // STEP 1 - Find event and verify organizer ownership
      const existingEvent = await tx.event.findFirst({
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
          approvedAt: true,
          publishedAt: true,
          rejectionReason: true,
        },
      });

      // STEP 2 - Check event exists
      if (!existingEvent) {
        throw new EventServiceError("Event not found", 404);
      }

      // STEP 3 - Prevent duplicate publishing
      if (existingEvent.status === "PUBLISHED") {
        throw new EventServiceError("Event is already published", 409);
      }

      // STEP 4 - Check rejected status
      if (existingEvent.status === "REJECTED") {
        throw new EventServiceError(
          "Rejected events cannot be published. Please update and resubmit the event for approval.",
          409,
        );
      }

      // STEP 5 - Only approved events can be published
      if (existingEvent.status !== "APPROVED") {
        throw new EventServiceError(
          "Only admin-approved events can be published",
          409,
        );
      }

      // STEP 6 - Verify event has an upcoming schedule
      const upcomingDate = await tx.eventDate.findFirst({
        where: {
          eventId,
          status: "SCHEDULED",

          startDateTime: {
            gt: new Date(),
          },
        },

        select: {
          id: true,
        },
      });

      if (!upcomingDate) {
        throw new EventServiceError(
          "Event must have at least one upcoming scheduled date before publishing",
          400,
        );
      }

      // STEP 7 - Generate publishing timestamp
      const publishedAt = new Date();

      // STEP 8 - Update event status
      const updatedEvent = await tx.event.updateMany({
        where: {
          id: eventId,
          businessDetailsId: businessId,
          isDeleted: false,

          deletedAt: null,
          status: "APPROVED",
        },

        data: {
          status: "PUBLISHED",
          publishedAt,
          rejectionReason: null,
        },
      });

      // STEP 9 - Prevent concurrent publishing
      if (updatedEvent.count !== 1) {
        throw new EventServiceError(
          "Event status has changed. Please refresh and try again.",
          409,
        );
      }

      // STEP 10 - Return published event
      const event = await tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        select: {
          id: true,
          visibility: true,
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
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,

      timeout: 30000,
    },
  );

  notifyEventPublished(publishedEvent.id, publishedEvent.title, visibility, businessId).catch((error) => {
    console.error("Failed to send event publication notifications", eventId, error);
  });
  return publishedEvent;
};

// ======================================================
// PAUSE EVENT SERVICE
// ======================================================

export const pauseEventService = async (
  businessId: string,
  eventId: string,
  pauseReason: string,
) => {
  return prisma.$transaction(
    async (tx) => {
      const event = await tx.event.findFirst({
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
        throw new EventServiceError("Event not found", 404);
      }

      if (event.status === "PAUSED") {
        throw new EventServiceError("Event is already paused", 409);
      }

      if (event.status !== "PUBLISHED") {
        throw new EventServiceError("Only published events can be paused", 400);
      }
      const now = new Date();

      const reason = pauseReason.trim();

      if (!reason) {
        throw new EventServiceError("Pause reason is required", 400);
      }
      const updated = await tx.event.updateMany({
        where: {
          id: eventId,
          businessDetailsId: businessId,
          isDeleted: false,

          deletedAt: null,
          status: "PUBLISHED",
        },
        data: {
          status: "PAUSED",
          pausedAt: now,
          pauseReason: reason,
        },
      });

      if (updated.count !== 1) {
        throw new EventServiceError("Event status changed. Please retry.", 409);
      }
      await syncPublishedReactivationLifecycle(
        tx,
        eventId,
        "PAUSED",
        now,
        reason,
      );

      return tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },
        select: {
          id: true,
          title: true,
          status: true,
          eventReactiveStatus: true,
          pausedAt: true,
          pauseReason: true,
          updatedAt: true,
        },
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5000,
      timeout: 15000,
    },
  );
};

// ======================================================
// COMPLETE EVENT SERVICE
// ======================================================

export const completeEventService = async (
  businessId: string,
  eventId: string,
  eventDateId: string,
) => {
  return prisma.$transaction(
    async (tx) => {
      const now = new Date();

      // Check event ownership

      const event = await tx.event.findFirst({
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
        throw new EventServiceError("Event not found", 404);
      }

      if (event.status !== "PUBLISHED" && event.status !== "PAUSED") {
        throw new EventServiceError(
          "Only published or paused events can be completed",
          400,
        );
      }

      // Check selected event occurrence

      const eventDate = await tx.eventDate.findFirst({
        where: {
          id: eventDateId,
          eventId: eventId,
        },
      });

      if (!eventDate) {
        throw new EventServiceError("Event date not found", 404);
      }

      if (eventDate.status === "COMPLETED") {
        throw new EventServiceError(
          "This event date is already completed",
          409,
        );
      }

      if (eventDate.status !== "SCHEDULED") {
        throw new EventServiceError(
          `Cannot complete an event date with status ${eventDate.status}`,
          400,
        );
      }

      // Prevent completion before event starts

      if (eventDate.startDateTime > now) {
        throw new EventServiceError("Event has not started yet", 400);
      }

      if (!eventDate.endDateTime) {
        throw new EventServiceError("Event end date and time is required", 400);
      }

      // Event has already reached expiry time

      if (eventDate.endDateTime <= now) {
        throw new EventServiceError("Event end time has passed", 409);
      }

      // Complete selected event occurrence

      const updatedDate = await tx.eventDate.updateMany({
        where: {
          id: eventDateId,
          eventId: eventId,
          status: "SCHEDULED",
        },
        data: {
          status: "COMPLETED",
          completedAt: now,
        },
      });

      if (updatedDate.count !== 1) {
        throw new EventServiceError(
          "Event date status changed. Please retry.",
          409,
        );
      }

      // Check remaining scheduled occurrences

      const remainingDates = await tx.eventDate.count({
        where: {
          eventId: eventId,
          status: "SCHEDULED",
        },
      });

      // Complete parent event only when
      // no scheduled occurrences remain

      if (remainingDates === 0) {
        const updatedEvent = await tx.event.updateMany({
          where: {
            id: eventId,
            businessDetailsId: businessId,
            isDeleted: false,

            deletedAt: null,
            status: {
              in: ["PUBLISHED", "PAUSED"],
            },
          },
          data: {
            status: "COMPLETED",
            completedAt: now,
          },
        });

        if (updatedEvent.count !== 1) {
          throw new EventServiceError(
            "Event status changed. Please retry.",
            409,
          );
        }
        await syncPublishedReactivationLifecycle(tx, eventId, "COMPLETED", now);
      }

      const result = await tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },
        select: {
          id: true,
          title: true,
          status: true,
          eventReactiveStatus: true,
          completedAt: true,
          updatedAt: true,
        },
      });

      return {
        ...result,
        eventDateId,
        eventDateStatus: "COMPLETED",
        eventDateCompletedAt: now,
        remainingScheduledDates: remainingDates,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5000,
      timeout: 15000,
    },
  );
};

// ======================================================
// VALID BOOKED SEATS FOR AUTOMATIC EVENT COMPLETION
// ======================================================

const lifecycleBookedTicketWhere = {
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
  },
} satisfies Prisma.EventBookingTicketWhereInput;

// ======================================================
// AUTO COMPLETE / EXPIRE EVENT SERVICE
// ======================================================

export const expireEventsService = async () => {
  const now = new Date();

  // ==================================================
  // STEP 1 - FIND ENDED EVENT OCCURRENCES
  // ==================================================

  const endedDates = await prisma.eventDate.findMany({
    where: {
      status: "SCHEDULED",

      endDateTime: {
        lte: now,
      },

      event: {
        is: {
          isDeleted: false,

          deletedAt: null,

          status: {
            in: ["PUBLISHED", "PAUSED"],
          },
        },
      },
    },

    select: {
      id: true,
      eventId: true,
    },

    orderBy: {
      endDateTime: "asc",
    },

    take: 200,
  });

  // ==================================================
  // STEP 2 - NO ENDED EVENTS
  // ==================================================

  if (endedDates.length === 0) {
    return {
      completedDateCount: 0,
      completedEventCount: 0,
      expiredDateCount: 0,
      expiredEventCount: 0,
      failedEventCount: 0,
    };
  }

  // ==================================================
  // STEP 3 - UNIQUE PARENT EVENT IDS
  // ==================================================

  const eventIds = [
    ...new Set(
      endedDates.map((date) => date.eventId),
    ),
  ];

  let completedDateCount = 0;
  let completedEventCount = 0;

  let expiredDateCount = 0;
  let expiredEventCount = 0;

  let failedEventCount = 0;

  // ==================================================
  // STEP 4 - PROCESS EACH EVENT
  // ==================================================

  for (const eventId of eventIds) {
    try {
      const result = await prisma.$transaction(
        async (tx) => {
          const counts = {
            completedDates: 0,
            completedEvents: 0,
            expiredDates: 0,
            expiredEvents: 0,
          };

          // ==========================================
          // STEP 4.1 - VALIDATE PARENT EVENT
          // ==========================================

          const event = await tx.event.findFirst({
            where: {
              id: eventId,

              isDeleted: false,

              deletedAt: null,

              status: {
                in: ["PUBLISHED", "PAUSED"],
              },
            },

            select: {
              id: true,
              status: true,
            },
          });

          if (!event) {
            return counts;
          }

          // ==========================================
          // STEP 4.2 - FIND ACTIVE REACTIVATION
          // ==========================================

          const activeReactivation =
            await tx.eventReactivation.findFirst({
              where: {
                eventId,

                status: {
                  in: ["PUBLISHED", "PAUSED"],
                },
              },

              orderBy: [
                {
                  publishedAt: "desc",
                },
                {
                  id: "desc",
                },
              ],

              select: {
                id: true,
              },
            });

          // ==========================================
          // STEP 4.3 - FIND ALL OVERDUE DATES
          // ==========================================

          const overdueDates =
            await tx.eventDate.findMany({
              where: {
                eventId,

                status: "SCHEDULED",

                endDateTime: {
                  lte: now,
                },
              },

              select: {
                id: true,
                reactivationId: true,
              },

              orderBy: {
                endDateTime: "asc",
              },
            });

          if (overdueDates.length === 0) {
            return counts;
          }

          // ==========================================
          // STEP 4.4 - FIND DATES WITH BOOKED SEATS
          // ==========================================

          const bookedDates =
            await tx.eventBooking.findMany({
              where: {
                eventId,

                eventDateId: {
                  in: overdueDates.map(
                    (date) => date.id,
                  ),
                },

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
                  some: lifecycleBookedTicketWhere,
                },
              },

              distinct: ["eventDateId"],

              select: {
                eventDateId: true,
              },
            });

          const bookedDateIds = new Set(
            bookedDates.map(
              (booking) => booking.eventDateId,
            ),
          );

          // ==========================================
          // STEP 4.5 - CLASSIFY EVENT DATES
          // ==========================================

          const completedDateIds: string[] = [];

          const expiredDateIds: string[] = [];

          for (const date of overdueDates) {
            if (bookedDateIds.has(date.id)) {
              completedDateIds.push(date.id);
            } else {
              expiredDateIds.push(date.id);
            }
          }

          // ==========================================
          // STEP 4.6 - COMPLETE BOOKED EVENT DATES
          // ==========================================

          if (completedDateIds.length > 0) {
            const completedDates =
              await tx.eventDate.updateMany({
                where: {
                  eventId,

                  id: {
                    in: completedDateIds,
                  },

                  status: "SCHEDULED",

                  endDateTime: {
                    lte: now,
                  },
                },

                data: {
                  status: "COMPLETED",

                  completedAt: now,

                  expiredAt: null,

                  isBookingEnabled: false,
                },
              });

            counts.completedDates =
              completedDates.count;
          }

          // ==========================================
          // STEP 4.7 - EXPIRE EMPTY EVENT DATES
          // ==========================================

          if (expiredDateIds.length > 0) {
            const expiredDates =
              await tx.eventDate.updateMany({
                where: {
                  eventId,

                  id: {
                    in: expiredDateIds,
                  },

                  status: "SCHEDULED",

                  endDateTime: {
                    lte: now,
                  },
                },

                data: {
                  status: "EXPIRED",

                  expiredAt: now,

                  completedAt: null,

                  isBookingEnabled: false,
                },
              });

            counts.expiredDates =
              expiredDates.count;
          }

          // ==========================================
          // STEP 4.8 - CHECK UPDATED DATES
          // ==========================================

          const totalUpdatedDates =
            counts.completedDates +
            counts.expiredDates;

          if (totalUpdatedDates === 0) {
            return counts;
          }

          // ==========================================
          // STEP 4.9 - CHECK REMAINING OCCURRENCES
          // ==========================================

          const remainingDates =
            await tx.eventDate.count({
              where: {
                eventId,

                status: "SCHEDULED",
              },
            });

          // Keep parent event active if another
          // scheduled occurrence still exists.

          if (remainingDates > 0) {
            return counts;
          }

          // ==========================================
          // STEP 4.10 - CHECK CURRENT EVENT LIFECYCLE
          // ==========================================

          const completedLifecycleDate =
            await tx.eventDate.findFirst({
              where: {
                eventId,

                reactivationId:
                  activeReactivation?.id ?? null,

                status: "COMPLETED",
              },

              select: {
                id: true,
              },
            });

          // At least one completed occurrence:
          // parent event is COMPLETED.
          //
          // No completed occurrence:
          // parent event is EXPIRED.

          const finalStatus = completedLifecycleDate
            ? "COMPLETED"
            : "EXPIRED";

          // ==========================================
          // STEP 4.11 - UPDATE PARENT EVENT
          // ==========================================

          const updatedEvent =
            await tx.event.updateMany({
              where: {
                id: eventId,

                isDeleted: false,

                deletedAt: null,

                status: event.status,
              },

              data: {
                status: finalStatus,

                completedAt:
                  finalStatus === "COMPLETED"
                    ? now
                    : null,

                expiredAt:
                  finalStatus === "EXPIRED"
                    ? now
                    : null,
              },
            });

          if (updatedEvent.count !== 1) {
            throw new EventServiceError(
              "Event status changed. Please retry.",
              409,
            );
          }

          // ==========================================
          // STEP 4.12 - SYNC REACTIVATION STATUS
          // ==========================================

          await syncPublishedReactivationLifecycle(
            tx,
            eventId,
            finalStatus,
            now,
          );

          // ==========================================
          // STEP 4.13 - UPDATE RESULT COUNTS
          // ==========================================

          if (finalStatus === "COMPLETED") {
            counts.completedEvents =
              updatedEvent.count;
          } else {
            counts.expiredEvents =
              updatedEvent.count;
          }

          return counts;
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .Serializable,

          maxWait: 5000,

          timeout: 15000,
        },
      );

      // ==============================================
      // STEP 5 - UPDATE TOTAL COUNTS
      // ==============================================

      completedDateCount +=
        result.completedDates;

      completedEventCount +=
        result.completedEvents;

      expiredDateCount +=
        result.expiredDates;

      expiredEventCount +=
        result.expiredEvents;

    } catch (error) {
      failedEventCount++;

      console.error(
        `[EVENT LIFECYCLE] Failed for event ${eventId}:`,
        error,
      );
    }
  }

  // ==================================================
  // STEP 6 - RETURN FINAL RESULT
  // ==================================================

  return {
    completedDateCount,
    completedEventCount,
    expiredDateCount,
    expiredEventCount,
    failedEventCount,
  };
};

// ======================================================
// CANCEL NORMAL EVENT SERVICE
// ======================================================

export const cancelEventService = async (
  businessId: string,
  eventId: string,
  input: CancelEventInput,
) => {
  return prisma.$transaction(
    async (tx) => {
      const now = new Date();

      const { eventDateId, cancellationReason } = input;

      // STEP 1 - Check event ownership

      const event = await tx.event.findFirst({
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
          eventReactiveStatus: true,
        },
      });

      if (!event) {
        throw new EventServiceError("Event not found", 404);
      }

      // STEP 2 - Prevent duplicate cancellation

      if (event.status === "CANCELLED") {
        throw new EventServiceError("Event is already cancelled", 409);
      }

      // STEP 3 - Validate parent event status

      if (event.status !== "PUBLISHED" && event.status !== "PAUSED") {
        throw new EventServiceError(
          "Only published or paused events can be cancelled",
          409,
        );
      }

      // STEP 4 - Find selected event date

      const eventDate = await tx.eventDate.findFirst({
        where: {
          id: eventDateId,
          eventId,
        },
      });

      if (!eventDate) {
        throw new EventServiceError("Event date not found", 404);
      }

      // STEP 5 - Only allow original event dates

      if (eventDate.reactivationId !== null) {
        throw new EventServiceError(
          "Please use the reactivation cancellation API for this event date",
          409,
        );
      }

      // STEP 6 - Prevent duplicate date cancellation

      if (eventDate.status === "CANCELLED") {
        throw new EventServiceError(
          "This event date is already cancelled",
          409,
        );
      }

      // STEP 7 - Validate event date status

      if (eventDate.status !== "SCHEDULED") {
        throw new EventServiceError(
          `Cannot cancel an event date with status ${eventDate.status}`,
          409,
        );
      }

      // STEP 8 - Validate event end time

      if (eventDate.endDateTime && eventDate.endDateTime <= now) {
        throw new EventServiceError("Event end time has passed", 409);
      }

      // STEP 9 - Check active bookings

      const activeBookings = await tx.eventBooking.count({
        where: {
          eventId,
          eventDateId,

          status: {
            in: [
              "PENDING",
              "PAYMENT_PENDING",
              "CONFIRMED",
              "REFUND_PENDING",
              "ATTENDED",
            ],
          },
        },
      });

      if (activeBookings > 0) {
        throw new EventServiceError(
          "This event date has active bookings. Resolve bookings and refunds before cancellation.",
          409,
        );
      }

      // STEP 10 - Cancel selected event date

      const updatedDate = await tx.eventDate.updateMany({
        where: {
          id: eventDateId,
          eventId,
          reactivationId: null,
          status: "SCHEDULED",
        },

        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancellationReason,
        },
      });

      if (updatedDate.count !== 1) {
        throw new EventServiceError(
          "Event date status changed. Please retry.",
          409,
        );
      }

      // STEP 11 - Check remaining scheduled dates

      const remainingDates = await tx.eventDate.count({
        where: {
          eventId,
          status: "SCHEDULED",
        },
      });

      // STEP 12 - Finalize parent event only
      // when no scheduled dates remain

      if (remainingDates === 0) {
        const originalDates = await tx.eventDate.findMany({
          where: {
            eventId,
            reactivationId: null,
          },

          select: {
            status: true,
          },
        });

        const hasCompletedDate = originalDates.some(
          (date) => date.status === "COMPLETED",
        );

        const hasExpiredDate = originalDates.some(
          (date) => date.status === "EXPIRED",
        );

        // Calculate final parent status

        const finalStatus = hasCompletedDate
          ? "COMPLETED"
          : hasExpiredDate
            ? "EXPIRED"
            : "CANCELLED";

        const updatedEvent = await tx.event.updateMany({
          where: {
            id: eventId,
            businessDetailsId: businessId,
            isDeleted: false,
            deletedAt: null,
            status: event.status,
          },

          data: {
            status: finalStatus,

            cancelledAt: finalStatus === "CANCELLED" ? now : null,

            cancellationReason:
              finalStatus === "CANCELLED" ? cancellationReason : null,

            completedAt: finalStatus === "COMPLETED" ? now : null,

            expiredAt: finalStatus === "EXPIRED" ? now : null,
          },
        });

        if (updatedEvent.count !== 1) {
          throw new EventServiceError(
            "Event status changed. Please retry.",
            409,
          );
        }
      }

      // STEP 13 - Fetch updated event

      const result = await tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        select: {
          id: true,
          title: true,
          status: true,
          eventReactiveStatus: true,

          cancelledAt: true,
          cancellationReason: true,

          pausedAt: true,
          pauseReason: true,

          completedAt: true,
          expiredAt: true,

          updatedAt: true,
        },
      });

      // STEP 14 - Return response

      return {
        ...result,

        eventDateId,

        eventDateStatus: "CANCELLED",

        eventDateCancelledAt: now,

        eventDateCancellationReason: cancellationReason,

        remainingScheduledDates: remainingDates,
      };
    },

    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,

      timeout: 15000,
    },
  );
};

// ======================================================
// RESUME PAUSED EVENT SERVICE
// ======================================================

export const resumeEventService = async (
  businessId: string,
  eventId: string,
) => {
  return prisma.$transaction(
    async (tx) => {
      const now = new Date();

      // ==========================================
      // STEP 1 - VALIDATE EVENT OWNERSHIP
      // ==========================================

      const event = await tx.event.findFirst({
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
          eventReactiveStatus: true,
        },
      });

      if (!event) {
        throw new EventServiceError("Event not found", 404);
      }

      // ==========================================
      // STEP 2 - VALIDATE EVENT STATUS
      // ==========================================

      if (event.status === "PUBLISHED") {
        throw new EventServiceError("Event is already published", 409);
      }

      if (event.status !== "PAUSED") {
        throw new EventServiceError("Only paused events can be resumed", 409);
      }

      // ==========================================
      // STEP 3 - CHECK ACTIVE EVENT DATES
      // ==========================================

      const scheduledDates = await tx.eventDate.count({
        where: {
          eventId,

          status: "SCHEDULED",

          OR: [
            {
              endDateTime: {
                gt: now,
              },
            },
            {
              endDateTime: null,

              startDateTime: {
                gt: now,
              },
            },
          ],
        },
      });

      if (scheduledDates === 0) {
        throw new EventServiceError(
          "No active scheduled dates available. Please reactivate the event with new dates.",
          409,
        );
      }

      // ==========================================
      // STEP 4 - RESUME EVENT
      // ==========================================

      const updatedEvent = await tx.event.updateMany({
        where: {
          id: eventId,

          businessDetailsId: businessId,

          isDeleted: false,

          deletedAt: null,

          status: "PAUSED",
        },

        data: {
          status: "PUBLISHED",
          pausedAt: null,
          pauseReason: null,
          resumedAt: now,
        },
      });

      if (updatedEvent.count !== 1) {
        throw new EventServiceError("Event status changed. Please retry.", 409);
      }

      // ==========================================
      // STEP 5 - SYNC REACTIVATION LIFECYCLE
      // ==========================================

      await syncPublishedReactivationLifecycle(tx, eventId, "PUBLISHED", now);

      // ==========================================
      // STEP 6 - RETURN UPDATED EVENT
      // ==========================================

      return tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        select: {
          id: true,

          title: true,

          status: true,

          eventReactiveStatus: true,

          pausedAt: true,

          pauseReason: true,
          resumedAt: true,
          publishedAt: true,

          updatedAt: true,
        },
      });
    },

    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,

      timeout: 15000,
    },
  );
};

export const getCheckedInUsers = async (
  businessId: string,
  params: { eventId: string; reactivationId?: string },
) => {
  const tickets = await prisma.eventBookingTicket.findMany({
    where: {
      cancelledAt: null,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      OR: [
        { checkedInAt: { not: null } },
        { guests: { some: { checkedInAt: { not: null }, isNoShow: false } } },
      ],
      booking: {
        eventId: params.eventId,
        eventDate: {
          eventId: params.eventId,
          event: { businessDetailsId: businessId, isDeleted: false, deletedAt: null },
          ...(params.reactivationId && { reactivationId: params.reactivationId }),
        },
      },
    },
    select: {
      ticketId: true,
      checkedInAt: true,
      booking: { select: { user: { select: { id: true, full_name: true } } } },
      guests: {
        select: {
          id: true,
          userId: true,
          fullName: true,
          checkedInAt: true,
          isNoShow: true,
        },
      },
    },
  });

  const users = tickets.flatMap(({ ticketId, checkedInAt, booking, guests }) => {
    // Use the purchaser only when the ticket has no guest records at all.
    if (!guests.length) {
      return [{ id: booking.user.id, name: booking.user.full_name ?? "", ticketId }];
    }

    return guests
      .filter(guest => !guest.isNoShow && (checkedInAt || guest.checkedInAt))
      .map(guest => ({ id: guest.userId ?? guest.id, name: guest.fullName, ticketId }));
  });

  return users.sort((a, b) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id) || a.ticketId.localeCompare(b.ticketId)
  );
};
