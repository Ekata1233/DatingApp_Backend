import { z } from "zod";

import {
  EventReportReason,
  EventReportStatus,
  EventReportAction,
} from "@prisma/client";

// ==========================================
// GET ALL REPORTS
// ==========================================

export const getAllAdminEventReportsSchema =
  z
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

      reason: z
        .nativeEnum(EventReportReason)
        .optional(),

      eventId: z.string().uuid().optional(),

      eventDateId: z.string().uuid().optional(),

      reactivationId: z
        .string()
        .uuid()
        .optional(),

      userId: z.string().uuid().optional(),

      businessId: z.string().uuid().optional(),

      search: z
        .string()
        .trim()
        .max(100)
        .optional(),
    })
    .strict();

// ==========================================
// REVIEW REPORT
// ==========================================

export const reviewEventReportSchema = z
  .object({
    status: z.enum([
      "UNDER_REVIEW",
      "RESOLVED",
      "REJECTED",
      "DISMISSED",
    ]),

    adminAction: z
      .nativeEnum(EventReportAction)
      .default("NONE"),

    adminNote: z
      .string()
      .trim()
      .max(2000)
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.status !== "UNDER_REVIEW" &&
      !data.adminNote
    ) {
      ctx.addIssue({
        code: "custom",

        path: ["adminNote"],

        message:
          "Admin note is required when closing a report",
      });
    }

    if (
      data.status !== "RESOLVED" &&
      data.adminAction !== "NONE"
    ) {
      ctx.addIssue({
        code: "custom",

        path: ["adminAction"],

        message:
          "Admin action can only be recorded for a resolved report",
      });
    }
  });

export type GetAllAdminEventReportsQuery =
  z.infer<
    typeof getAllAdminEventReportsSchema
  >;

export type ReviewEventReportInput =
  z.infer<typeof reviewEventReportSchema>;