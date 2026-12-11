import { EventBookingStatus, EventRefundMethod,  } from "@prisma/client";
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
    reason: z
      .string()
      .trim()
      .max(100, "Reason cannot exceed 100 characters")
      .optional(),

    refundMethod: z
      .nativeEnum(EventRefundMethod)
      .optional(),

    expectedRefundAmount: z
      .number()
      .finite()
      .nonnegative(),
  })
  .superRefine((data, ctx) => {
    // ================================================
    // REFUND METHOD REQUIRED
    // ================================================

    if (
      data.expectedRefundAmount > 0 &&
      !data.refundMethod
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["refundMethod"],
        message: "Please select a refund method",
      });
    }
  });

export type GetUserEventBookingsQuery = z.infer<
  typeof getUserEventBookingsSchema
>;

export type CancelEventBookingInput = z.infer<
  typeof cancelEventBookingSchema
>;