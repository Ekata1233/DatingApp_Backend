import { z } from "zod";

import {
  EventReactiveStatus,
  EventDateStatus,
  EventDurationType,
} from "@prisma/client";

// ======================================================
// REACTIVATION ID VALIDATION
// ======================================================

export const adminReactivationIdSchema = z
  .string()
  .uuid("Invalid reactivation ID");

// ======================================================
// GET ALL REACTIVATION QUERY VALIDATION
// ======================================================

export const adminReactivationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),

    // Reactivation status filter
    status: z
      .nativeEnum(EventReactiveStatus)
      .optional(),

    // NEW - Event date status filter
    eventDateStatus: z
      .nativeEnum(EventDateStatus)
      .optional(),

    // Original event ID filter
    eventId: z.string().uuid().optional(),
    eventDurationType: z
  .nativeEnum(EventDurationType)
  .optional(),
  })
  .strict();

// ======================================================
// REVIEW REACTIVATION VALIDATION
// ======================================================

export const reviewReactivationSchema =
  z.discriminatedUnion("status", [
    z
      .object({
        status: z.literal("UNDER_REVIEW"),
      })
      .strict(),

    z
      .object({
        status: z.literal("APPROVED"),
      })
      .strict(),

    z
      .object({
        status: z.literal("REJECTED"),

        rejectionReason: z
          .string()
          .trim()
          .min(1, "Rejection reason is required")
          .max(1000),
      })
      .strict(),
  ]);

// ======================================================
// TYPES
// ======================================================

export type AdminReactivationQuery = z.infer<
  typeof adminReactivationQuerySchema
>;

export type ReviewReactivationInput = z.infer<
  typeof reviewReactivationSchema
>;