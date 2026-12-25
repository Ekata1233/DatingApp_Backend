import { z } from "zod";

export const reviewIdSchema = z.string().uuid();

export const createHostReviewSchema = z.strictObject({
  hostId: reviewIdSchema.optional(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(500).optional(),
  isAnonymous: z.boolean().default(false),
});

export const reviewQuerySchema = z.strictObject({
  hostId: reviewIdSchema.optional(),
  eventId: reviewIdSchema.optional(),
  eventDateId: reviewIdSchema.optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const hostReviewQuerySchema = reviewQuerySchema.omit({ hostId: true })
  .extend({ businessId: reviewIdSchema.optional() });
