import { EventBookingStatus } from "@prisma/client";
import { z } from "zod";

export const bookingIdSchema = z.string().uuid();

export const getUserEventBookingsSchema = z
  .object({
    status: z
      .union([
        z.literal("ALL"),
        z.nativeEnum(EventBookingStatus),
      ])
      .default("ALL"),

    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),
  })
  .strict();

export const cancelEventBookingSchema = z
  .object({
    reason: z.string().trim().min(1).max(100),

    comment: z
      .string()
      .trim()
      .max(500)
      .optional(),
  })
  .strict();

export type GetUserEventBookingsQuery = z.infer<
  typeof getUserEventBookingsSchema
>;

export type CancelEventBookingInput = z.infer<
  typeof cancelEventBookingSchema
>;