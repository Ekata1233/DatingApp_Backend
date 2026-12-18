import { z } from "zod";

import {
  EventStatus,
  EventDateStatus,
  EventDurationType,
} from "@prisma/client";

// ======================================================
// GET ALL ADMIN EVENTS QUERY VALIDATION
// ======================================================

export const getAllAdminEventsQuerySchema = z.object({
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

  // EVENT STATUS FILTER

  status: z
    .nativeEnum(EventStatus)
    .optional(),

  // EVENT DATE STATUS FILTER

  eventDateStatus: z
    .nativeEnum(EventDateStatus)
    .optional(),

  // SINGLE DAY / MULTI DAY FILTER

  eventDurationType: z
    .nativeEnum(EventDurationType)
    .optional(),
});

export type GetAllAdminEventsQuery = z.infer<
  typeof getAllAdminEventsQuerySchema
>;
// ======================================================
// ADMIN EVENT APPROVE / REJECT VALIDATION
// ======================================================

export const adminEventIdSchema = z.string().uuid({
  message: "Invalid event ID",
});

export const setAdminEventTrendingSchema = z.strictObject({
  isTrending: z.boolean(),
});

export const reviewAdminEventSchema = z
  .discriminatedUnion("status", [

    // UNDER REVIEW EVENT
z.object({
  status: z.literal("UNDER_REVIEW"),
}).strict(),
    // APPROVE EVENT
    z.object({
      status: z.literal("APPROVED"),
    }).strict(),

    // REJECT EVENT
    z.object({
      status: z.literal("REJECTED"),

      rejectionReason: z
        .string()
        .trim()
        .min(1, "Rejection reason is required")
        .max(1000, "Rejection reason cannot exceed 1000 characters"),
    }).strict(),
  ]);

export type ReviewAdminEventInput = z.infer<
  typeof reviewAdminEventSchema
>;
