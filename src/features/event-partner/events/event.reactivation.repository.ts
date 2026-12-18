import { Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import {
  GetReactivationQuery,
} from "./event.reactivation.types";

import {
  buildReactivationStatusFilter,
  resolveEffectiveDateStatus,
  resolveEventDisplayStatus,
} from "./event.status.helper";

// ======================================================
// REACTIVATION INCLUDE
// ======================================================

export const reactivationInclude = {
  event: {
    select: {
      id: true,
      title: true,
      eventDurationType: true,
      tripType: true,
      status: true,
      eventReactiveStatus: true,
      businessDetailsId: true,
    },
  },

  // PROPOSED DATES

  dates: {
    orderBy: {
      startDateTime: "asc",
    },
  },

  // ACTUAL PUBLISHED DATES

  publishedDates: {
    orderBy: {
      startDateTime: "asc",
    },
  },
} satisfies Prisma.EventReactivationInclude;

// ======================================================
// FIND ORGANIZER'S REACTIVATION
// ======================================================

export const findOwnedReactivation = async (
  tx: Prisma.TransactionClient,
  businessId: string,
  eventId: string,
  reactivationId: string,
) => {
  return tx.eventReactivation.findFirst({
    where: {
      id: reactivationId,

      eventId,

      event: {
        is: {
          businessDetailsId: businessId,

          isDeleted: false,

          deletedAt: null,
        },
      },
    },

    include: reactivationInclude,
  });
};

// ======================================================
// GET REACTIVATION HISTORY
// ======================================================

export const findAllReactivations = async (
  businessId: string,
  eventId: string,
  query: GetReactivationQuery,
) => {
  const {
    page,
    limit,
    status,
    eventDateStatus,
  } = query;

  // ==========================================
  // REACTIVATION FILTERS
  // ==========================================

  const where: Prisma.EventReactivationWhereInput =
    {
      eventId,

      event: {
        is: {
          businessDetailsId: businessId,

          isDeleted: false,

          deletedAt: null,
        },
      },

      // COMMON REACTIVATION STATUS FILTER

      ...buildReactivationStatusFilter(
        status,
        eventDateStatus,
      ),
    };

  // ==========================================
  // FETCH ITEMS AND TOTAL COUNT
  // ==========================================

  const [items, total] =
    await prisma.$transaction([
      prisma.eventReactivation.findMany({
  where,

  include: {
    ...reactivationInclude,

    event: {
      select: {
        ...reactivationInclude.event.select,

        // SINGLE_DAY event photo
        venue: {
          select: {
            photoUrl: true,
          },
        },

        // MULTI_DAY event first photo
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
      },
    },
  },

  orderBy: [
    { createdAt: "desc" },
    { id: "desc" },
  ],

  skip: (page - 1) * limit,

  take: limit,
}),

      prisma.eventReactivation.count({
        where,
      }),
    ]);

  // ==========================================
  // FORMAT REACTIVATION RESPONSE
  // ==========================================

  const formattedItems = items.map(
    (reactivation) => {
      const eventDateStatus =
        resolveEffectiveDateStatus(
          reactivation.publishedDates,
        );

      const displayStatus =
        resolveEventDisplayStatus(
          reactivation.status,
          reactivation.publishedDates,
        );

     const { photos, venue, ...eventDetails } =
  reactivation.event;

return {
  ...reactivation,

  event: eventDetails,

  // Event photo based on duration type
  photoUrl:
    reactivation.event.eventDurationType === "MULTI_DAY"
      ? (photos[0]?.photoUrl ?? null)
      : (venue?.photoUrl ?? null),

  eventDateStatus,

  displayStatus,

  eventDateStatuses:
    reactivation.publishedDates.map(
      (date) => date.status,
    ),
};
    },
  );

  // ==========================================
  // FINAL RESPONSE
  // ==========================================

  return {
    items: formattedItems,

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(
        total / limit,
      ),

      hasNextPage:
        page * limit < total,

      hasPreviousPage: page > 1,
    },
  };
};