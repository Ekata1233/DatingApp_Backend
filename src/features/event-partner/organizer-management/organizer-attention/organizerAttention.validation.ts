import { z } from "zod";

import {
  OrganizerAttentionType,
  OrganizerAttentionPriority,
  OrganizerAttentionStatus,
} from "@prisma/client";

// ==========================================
// GET ALL ATTENTION VALIDATION
// ==========================================

export const getOrganizerAttentionsQuerySchema = z.object({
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

  type: z.nativeEnum(OrganizerAttentionType).optional(),

  priority: z.nativeEnum(
    OrganizerAttentionPriority,
  ).optional(),

  status: z
    .nativeEnum(OrganizerAttentionStatus)
    .default(OrganizerAttentionStatus.PENDING),

  search: z
    .string()
    .trim()
    .max(100)
    .optional(),
});

// ==========================================
// ATTENTION ID PARAM VALIDATION
// ==========================================

export const organizerAttentionParamsSchema = z.object({
  attentionId: z
    .string()
    .uuid("Invalid attention ID"),
});

// ==========================================
// ATTENTION SUMMARY VALIDATION
// ==========================================

export const organizerAttentionSummaryQuerySchema =
  z.object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(20)
      .default(5),
  });

// ==========================================
// INFERRED TYPES
// ==========================================

export type GetOrganizerAttentionsQuery = z.infer<
  typeof getOrganizerAttentionsQuerySchema
>;

export type OrganizerAttentionParams = z.infer<
  typeof organizerAttentionParamsSchema
>;

export type OrganizerAttentionSummaryQuery = z.infer<
  typeof organizerAttentionSummaryQuerySchema
>;