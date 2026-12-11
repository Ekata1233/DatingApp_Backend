import { z } from "zod";
import type { EventLikeParams, LikedEventsQuery } from "./event-like.types";

export const eventLikeParamsSchema = z.object({
  eventId: z.string().uuid(),
}) satisfies z.ZodType<EventLikeParams>;

export const likedEventsQuerySchema = z.strictObject({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().min(1).max(1_000_000)).default(1),
  limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().min(1).max(100)).default(20),
}) satisfies z.ZodType<LikedEventsQuery>;
