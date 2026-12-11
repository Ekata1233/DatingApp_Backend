import {
  Prisma,
  EventVisibility,
} from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import {
  CreateEventReportInput,
  GetMyEventReportsQuery,
  EventReportError,
} from "./eventReport.types";

import {
  findActiveEventReport,
  findMyEventReports,
  findMyEventReportById,
  userEventReportSelect,
} from "./eventReport.repository";
import { getUserEventMembership } from "../events/userEvent.repository";

// Use your existing membership helper.
// Adjust this import to its actual location.


// ==========================================
// GET REPORT REASONS
// ==========================================

export const getEventReportReasonsService = () => {
  return [
    {
      value: "MISLEADING_INFORMATION",
      label: "Misleading event information",
      description:
        "Incorrect event details, location or timing",
      requiresBooking: false,
    },

    {
      value: "FAKE_EVENT",
      label: "Fake event or scam",
      description:
        "Fraudulent or suspicious event listing",
      requiresBooking: false,
    },

    {
      value: "SAFETY_CONCERN",
      label: "Safety or security concern",
      description:
        "Unsafe venue, activities or arrangements",
      requiresBooking: false,
    },

    {
      value: "INAPPROPRIATE_CONTENT",
      label: "Inappropriate content",
      description:
        "Offensive event photos or descriptions",
      requiresBooking: false,
    },

    {
      value: "HARASSMENT_OR_DISCRIMINATION",
      label: "Harassment or discrimination",
      description:
        "Abusive or discriminatory behaviour",
      requiresBooking: false,
    },

    {
      value: "PAYMENT_ISSUE",
      label: "Suspicious pricing or payment",
      description:
        "Unauthorized payment or suspicious charges",
      requiresBooking: false,
    },

    {
      value: "EVENT_NOT_AS_DESCRIBED",
      label: "Event not as described",
      description:
        "Actual event differs from advertised details",
      requiresBooking: true,
    },

    {
      value: "SPAM",
      label: "Spam or duplicate event",
      description:
        "Repeated or unwanted event listings",
      requiresBooking: false,
    },

    {
      value: "OTHER",
      label: "Other",
      description:
        "Any other event-related issue",
      requiresBooking: false,
      requiresDescription: true,
    },
  ].map((reason) => ({
    requiresDescription: false,

    ...reason,
  }));
};

// ==========================================
// CREATE EVENT REPORT
// ==========================================

export const createEventReportService = async (
  userId: string,
  eventId: string,
  input: CreateEventReportInput,
  evidencePhotos: string[] = [],
) => {
  const now = new Date();

  const membership =
    await getUserEventMembership(userId, now);

  const allowedVisibility: EventVisibility[] =
    Array.isArray(membership.visibility)
      ? membership.visibility
      : [membership.visibility];

  // Retry serialization conflicts
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          // ==================================
          // STEP 1 - VALIDATE USER
          // ==================================

          const user = await tx.user.findFirst({
            where: {
              id: userId,

              account_status: "ACTIVE",
            },

            select: {
              id: true,
            },
          });

          if (!user) {
            throw new EventReportError(
              "Active user account not found",
              403,
            );
          }

          // ==================================
          // STEP 2 - VALIDATE EVENT
          // ==================================

          const event = await tx.event.findFirst({
            where: {
              id: eventId,

              isDeleted: false,

              deletedAt: null,
            },

            select: {
              id: true,

              title: true,

              status: true,

              visibility: true,

              publishedAt: true,
            },
          });

          if (!event) {
            throw new EventReportError(
              "Event not found",
              404,
            );
          }

          // ==================================
          // STEP 3 - VALIDATE BOOKING
          // ==================================

          let eventDateId =
            input.eventDateId ?? null;

          let bookingId =
            input.bookingId ?? null;

          if (bookingId) {
            const booking =
              await tx.eventBooking.findFirst({
                where: {
                  id: bookingId,

                  eventId,

                  userId,
                },

                select: {
                  id: true,

                  eventDateId: true,

                  status: true,

                  paymentStatus: true,

                  confirmedAt: true,

                  eventDate: {
                    select: {
                      startDateTime: true,
                    },
                  },
                },
              });

            if (!booking) {
              throw new EventReportError(
                "Invalid booking for this event",
                404,
              );
            }

            if (
              eventDateId &&
              eventDateId !== booking.eventDateId
            ) {
              throw new EventReportError(
                "Booking does not belong to the selected event date",
                400,
              );
            }

            // Automatically resolve event date
            // from booking if not provided.

            eventDateId = booking.eventDateId;

            if (
              input.reason ===
              "EVENT_NOT_AS_DESCRIBED"
            ) {
              const validStatuses = [
                "CONFIRMED",
                "PARTIALLY_CANCELLED",
                "ATTENDED",
                "COMPLETED",
              ];

              if (
                !validStatuses.includes(
                  booking.status,
                ) ||
                booking.paymentStatus !== "PAID" ||
                booking.eventDate.startDateTime > now
              ) {
                throw new EventReportError(
                  "A valid paid booking for a started event is required",
                  400,
                );
              }
            }
          }

          // ==================================
          // STEP 4 - VALIDATE EVENT ACCESS
          // ==================================

          const hasBooking =
            bookingId !== null
              ? true
              : !!(await tx.eventBooking.findFirst({
                  where: {
                    eventId,

                    userId,

                    confirmedAt: {
                      not: null,
                    },
                  },

                  select: {
                    id: true,
                  },
                }));

          const canViewEvent =
            event.status === "PUBLISHED" &&
            event.visibility !== null &&
            allowedVisibility.includes(
              event.visibility,
            );

          if (!canViewEvent && !hasBooking) {
            throw new EventReportError(
              "Event is not accessible",
              403,
            );
          }

          // ==================================
          // STEP 5 - VALIDATE EVENT DATE
          // ==================================

          if (eventDateId) {
            const eventDate =
              await tx.eventDate.findFirst({
                where: {
                  id: eventDateId,

                  eventId,
                },

                select: {
                  id: true,

                  status: true,

                  reactivationId: true,
                },
              });

            if (!eventDate) {
              throw new EventReportError(
                "Event date does not belong to this event",
                400,
              );
            }

            console.log(
              "[EVENT REPORT] Event date:",
              {
                eventDateId: eventDate.id,

                reactivationId:
                  eventDate.reactivationId,

                isReactivatedEvent:
                  !!eventDate.reactivationId,
              },
            );
          }

          // ==================================
          // STEP 6 - PREVENT DUPLICATE REPORT
          // ==================================

          const existingReport =
            await findActiveEventReport(
              tx,
              userId,
              eventId,
              eventDateId,
            );

          if (existingReport) {
            throw new EventReportError(
              "You already have an active report for this event or event date",
              409,
            );
          }

          // ==================================
          // STEP 7 - RATE LIMIT
          // ==================================

          const oneHourAgo = new Date(
            now.getTime() - 60 * 60 * 1000,
          );

          const recentReports =
            await tx.eventReport.count({
              where: {
                userId,

                createdAt: {
                  gte: oneHourAgo,
                },
              },
            });

          if (recentReports >= 10) {
            throw new EventReportError(
              "Too many reports. Please try again later",
              429,
            );
          }

          // ==================================
          // STEP 8 - CREATE REPORT
          // ==================================

          const report =
            await tx.eventReport.create({
              data: {
                eventId,

                userId,

                eventDateId,

                bookingId,

                reason: input.reason,

                description:
                  input.description || null,

                evidencePhotos: evidencePhotos,

                status: "PENDING",

                adminAction: "NONE",
              },

              select: userEventReportSelect,
            });

          return report;
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .Serializable,

          maxWait: 5000,

          timeout: 15000,
        },
      );
    } catch (error) {
      if (
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034" &&
        attempt < 2
      ) {
        continue;
      }

      throw error;
    }
  }

  throw new EventReportError(
    "Unable to submit report. Please try again",
    409,
  );
};

// ==========================================
// GET MY REPORTS
// ==========================================

export const getMyEventReportsService = async (
  userId: string,
  query: GetMyEventReportsQuery,
) => {
  const { page, limit, status, eventId } = query;

  const where: Prisma.EventReportWhereInput = {
    userId,
  };

  if (status) {
    where.status = status;
  }

  if (eventId) {
    where.eventId = eventId;
  }

  const { reports, total } =
    await findMyEventReports(
      where,
      page,
      limit,
    );

  const items = reports.map((report) => ({
    ...report,

    isReactivatedEvent:
      !!report.eventDate?.reactivationId,

    reactivationId:
      report.eventDate?.reactivationId ?? null,
  }));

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

// ==========================================
// GET SINGLE REPORT
// ==========================================

export const getMyEventReportByIdService =
  async (
    userId: string,
    reportId: string,
  ) => {
    const report =
      await findMyEventReportById(
        userId,
        reportId,
      );

    if (!report) {
      throw new EventReportError(
        "Report not found",
        404,
      );
    }

    return {
      ...report,

      isReactivatedEvent:
        !!report.eventDate?.reactivationId,

      reactivationId:
        report.eventDate?.reactivationId ?? null,
    };
  };