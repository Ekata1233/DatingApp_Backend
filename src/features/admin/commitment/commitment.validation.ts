import { z } from "zod";

import {
  RelationshipTag,
  UserRelationshipStatus,
} from "@prisma/client";

// ======================================================
// GET ALL COMMITMENTS
// ======================================================

export const getCommitmentsQuerySchema = z.object({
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

  search: z.string()
    .trim()
    .max(100)
    .optional(),

  city: z.string()
    .trim()
    .max(100)
    .optional(),

  tag: z.nativeEnum(
    RelationshipTag,
  ).optional(),

  status: z.nativeEnum(
    UserRelationshipStatus,
  ).optional(),
});

// ======================================================
// RELATIONSHIP ID
// ======================================================

export const commitmentIdSchema = z.string().uuid(
  "Invalid relationship ID",
);