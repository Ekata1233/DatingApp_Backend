import { Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

// ==========================================
// USER REPORT SELECT
// ==========================================

export const userEventReportSelect = {
  id: true,

  eventId: true,

  eventDateId: true,

  bookingId: true,

  reason: true,

  description: true,
evidencePhotos: true,
  status: true,

  adminAction: true,

  reviewedAt: true,

  resolvedAt: true,

  rejectedAt: true,

  dismissedAt: true,

  createdAt: true,

  updatedAt: true,

  event: {
    select: {
      id: true,

      title: true,

      eventDurationType: true,

      tripType: true,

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
    },
  },

  eventDate: {
    select: {
      id: true,

      startDateTime: true,

      endDateTime: true,

      timezone: true,

      reactivationId: true,

      status: true,
    },
  },

  booking: {
    select: {
      id: true,

      bookingNumber: true,

      status: true,

      paymentStatus: true,
    },
  },
} satisfies Prisma.EventReportSelect;

// ==========================================
// FIND EXISTING ACTIVE REPORT
// ==========================================

export const findActiveEventReport = (
  tx: Prisma.TransactionClient,
  userId: string,
  eventId: string,
  eventDateId: string | null,
) => {
  return tx.eventReport.findFirst({
    where: {
      userId,

      eventId,

      eventDateId,

      status: {
        in: ["PENDING", "UNDER_REVIEW"],
      },
    },

    select: {
      id: true,

      status: true,
    },
  });
};

// ==========================================
// GET USER REPORTS
// ==========================================

export const findMyEventReports = async (
  where: Prisma.EventReportWhereInput,
  page: number,
  limit: number,
) => {
  const skip = (page - 1) * limit;

  const [reports, total] =
    await prisma.$transaction([
      prisma.eventReport.findMany({
        where,

        skip,

        take: limit,

        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "desc",
          },
        ],

        select: userEventReportSelect,
      }),

      prisma.eventReport.count({
        where,
      }),
    ]);

  return {
    reports,
    total,
  };
};

// ==========================================
// GET SINGLE USER REPORT
// ==========================================

export const findMyEventReportById = (
  userId: string,
  reportId: string,
) => {
  return prisma.eventReport.findFirst({
    where: {
      id: reportId,

      userId,
    },

    select: userEventReportSelect,
  });
};