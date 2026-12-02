import { z } from "zod";

import {
  EventReportReason,
  EventReportStatus,
} from "@prisma/client";

// ==========================================
// UUID VALIDATION
// ==========================================

export const reportIdSchema = z.string().uuid();

export const reportEventIdSchema = z.string().uuid();

// ==========================================
// CREATE EVENT REPORT
// ==========================================

export const createEventReportSchema = z
  .object({
    reason: z.nativeEnum(EventReportReason),

    description: z
      .string()
      .trim()
      .max(2000)
      .optional(),

    eventDateId: z.string().uuid().optional(),

    bookingId: z.string().uuid().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.reason === "OTHER" &&
      !data.description
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["description"],
        message:
          "Description is required for OTHER reason",
      });
    }

    if (
      data.reason === "EVENT_NOT_AS_DESCRIBED" &&
      !data.bookingId
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["bookingId"],
        message:
          "Booking ID is required for this report reason",
      });
    }
  });

// ==========================================
// GET MY REPORTS
// ==========================================

export const getMyEventReportsSchema = z
  .object({
    page: z.coerce
      .number()
      .int()
      .min(1)
      .default(1),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),

    status: z
      .nativeEnum(EventReportStatus)
      .optional(),

    eventId: z.string().uuid().optional(),
  })
  .strict();