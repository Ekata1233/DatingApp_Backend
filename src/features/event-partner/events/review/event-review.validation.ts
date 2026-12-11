import { z } from "zod";

export const eventReviewParamsSchema = z.object({
  eventId: z.string().uuid(),
});

export const eventReviewQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
