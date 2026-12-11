import { z } from "zod";

export const notificationPageSchema = z.object({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(1_000_000)).default(1),
  limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(100)).default(20),
});

export const notificationParamsSchema = z.object({ notificationId: z.string().uuid() });
export const notificationReadSchema = z.object({
  notificationIds: z.array(z.string().uuid()).optional(),
}).default({});
