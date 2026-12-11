import { Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import {
  EventReportError,
} from "../../user/event-reports/eventReport.types";

import {
  GetAllAdminEventReportsQuery,
  ReviewEventReportInput,
} from "./adminEventReport.validation";

// ==========================================
// ADMIN REPORT SELECT
// ==========================================

const adminReportSelect = {
  id: true,

  eventId: true,

  userId: true,

  eventDateId: true,

  bookingId: true,

  reason: true,

  description: true,

  status: true,

  adminAction: true,

  adminNote: true,

  reviewedById: true,

  reviewedAt: true,

  resolvedAt: true,

  rejectedAt: true,

  dismissedAt: true,

  createdAt: true,

  updatedAt: true,

  user: {
    select: {
      id: true,

      full_name: true,

      email: true,

      phone_number: true,
    },
  },

  event: {
    select: {
      id: true,

      title: true,

      eventDurationType: true,

      tripType: true,

      status: true,

      eventReactiveStatus: true,

      businessDetailsId: true,

      businessDetails: {
        select: {
          id: true,

          brandName: true,

          legalName: true,
        },
      },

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

      status: true,

      reactivationId: true,
    },
  },

  booking: {
    select: {
      id: true,

      bookingNumber: true,

      status: true,

      paymentStatus: true,

      refundStatus: true,

      totalAmount: true,

      paidAmount: true,
    },
  },
} satisfies Prisma.EventReportSelect;

// ==========================================
// GET ALL ADMIN REPORTS
// ==========================================

export const getAllAdminEventReportsService =
  async (
    query: GetAllAdminEventReportsQuery,
  ) => {
    const {
      page,
      limit,
      status,
      reason,
      eventId,
      eventDateId,
      reactivationId,
      userId,
      businessId,
      search,
    } = query;

    const skip = (page - 1) * limit;

    const where: Prisma.EventReportWhereInput =
      {};

    // Filters

    if (status) {
      where.status = status;
    }

    if (reason) {
      where.reason = reason;
    }

    if (eventId) {
      where.eventId = eventId;
    }

    if (eventDateId) {
      where.eventDateId = eventDateId;
    }

    if (userId) {
      where.userId = userId;
    }

    if (businessId) {
      where.event = {
        businessDetailsId: businessId,
      };
    }

    // Reactivated event filter

    if (reactivationId) {
      where.eventDate = {
        is: {
          reactivationId,
        },
      };
    }

    // Search

    if (search) {
      where.OR = [
        {
          event: {
            title: {
              contains: search,

              mode: "insensitive",
            },
          },
        },

        {
          user: {
            full_name: {
              contains: search,

              mode: "insensitive",
            },
          },
        },

        {
          description: {
            contains: search,

            mode: "insensitive",
          },
        },

        {
          booking: {
            is: {
              bookingNumber: {
                contains: search,

                mode: "insensitive",
              },
            },
          },
        },
      ];
    }

    // Status counts ignore selected status,
    // but respect the other filters.

    const summaryWhere = {
      ...where,
    };

    delete summaryWhere.status;

    const [
      reports,
      total,
      statusCounts,
    ] = await prisma.$transaction([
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

        select: adminReportSelect,
      }),

      prisma.eventReport.count({
        where,
      }),

      prisma.eventReport.groupBy({
        by: ["status"],

        where: summaryWhere,

        orderBy: {
          status: "asc",
        },

        _count: {
          id: true,
        },
      }),
    ]);

    const counts = {
      PENDING: 0,

      UNDER_REVIEW: 0,

      RESOLVED: 0,

      REJECTED: 0,

      DISMISSED: 0,
    };

    for (const item of statusCounts) {
counts[item.status] =
  typeof item._count === "object" && item._count !== null
    ? (item._count.id ?? 0)
    : 0;    }

    return {
      summary: {
        totalReports:
          counts.PENDING +
          counts.UNDER_REVIEW +
          counts.RESOLVED +
          counts.REJECTED +
          counts.DISMISSED,

        pendingReports: counts.PENDING,

        underReviewReports:
          counts.UNDER_REVIEW,

        resolvedReports: counts.RESOLVED,

        rejectedReports: counts.REJECTED,

        dismissedReports: counts.DISMISSED,
      },

      items: reports.map((report) => ({
        ...report,

        isReactivatedEvent:
          !!report.eventDate?.reactivationId,

        reactivationId:
          report.eventDate?.reactivationId ??
          null,
      })),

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

// ==========================================
// GET SINGLE ADMIN REPORT
// ==========================================

export const getAdminEventReportByIdService =
  async (reportId: string) => {
    const report =
      await prisma.eventReport.findUnique({
        where: {
          id: reportId,
        },

        select: adminReportSelect,
      });

    if (!report) {
      throw new EventReportError(
        "Event report not found",
        404,
      );
    }

    return {
      ...report,

      isReactivatedEvent:
        !!report.eventDate?.reactivationId,

      reactivationId:
        report.eventDate?.reactivationId ??
        null,
    };
  };

// ==========================================
// REVIEW EVENT REPORT
// ==========================================



export const reviewEventReportService = async (
  reportId: string,
  input: ReviewEventReportInput,
) => {
  return prisma.$transaction(
    async (tx) => {
      const now = new Date();

      // ======================================
      // STEP 1 - FIND REPORT
      // ======================================

      const report =
        await tx.eventReport.findUnique({
          where: {
            id: reportId,
          },

          select: {
            id: true,

            eventId: true,

            eventDateId: true,

            status: true,
          },
        });

      if (!report) {
        throw new EventReportError(
          "Event report not found",
          404,
        );
      }

      // ======================================
      // STEP 2 - VALIDATE CURRENT STATUS
      // ======================================

      if (
        !["PENDING", "UNDER_REVIEW"].includes(
          report.status,
        )
      ) {
        throw new EventReportError(
          "This report has already been closed",
          409,
        );
      }

      if (report.status === input.status) {
        throw new EventReportError(
          "Report already has this status",
          409,
        );
      }

      if (
        input.adminAction === "CANCEL_EVENT_DATE" &&
        !report.eventDateId
      ) {
        throw new EventReportError(
          "Event date is required for this action",
          400,
        );
      }

      // ======================================
      // STEP 3 - PREPARE REVIEW DATA
      // ======================================

      const updateData:
        Prisma.EventReportUpdateManyMutationInput = {
          status: input.status,

          adminAction: input.adminAction,

          adminNote: input.adminNote,

          // Admin authentication not implemented
          reviewedById: null,

          reviewedAt: now,

          resolvedAt:
            input.status === "RESOLVED"
              ? now
              : null,

          rejectedAt:
            input.status === "REJECTED"
              ? now
              : null,

          dismissedAt:
            input.status === "DISMISSED"
              ? now
              : null,
        };

      // ======================================
      // STEP 4 - UPDATE REPORT
      // ======================================

      const updated =
        await tx.eventReport.updateMany({
          where: {
            id: reportId,

            status: report.status,
          },

          data: updateData,
        });

      if (updated.count !== 1) {
        throw new EventReportError(
          "Report was modified by another request",
          409,
        );
      }

      // ======================================
      // STEP 5 - RETURN UPDATED REPORT
      // ======================================

      return tx.eventReport.findUniqueOrThrow({
        where: {
          id: reportId,
        },

        select: adminReportSelect,
      });
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,

      timeout: 15000,
    },
  );
};