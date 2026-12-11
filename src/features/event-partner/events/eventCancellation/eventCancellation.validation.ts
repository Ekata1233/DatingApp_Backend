import { EventRefundMethod } from "@prisma/client";
import { z } from "zod";

// ======================================================
// BOOKING ID PARAMS
// ======================================================

export const bookingIdParamsSchema = z.object({
  bookingId: z.string().uuid("Invalid booking ID"),
});

// ======================================================
// CANCEL EVENT BOOKING BODY
// ======================================================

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

    payoutMethodId: z
      .string()
      .uuid("Invalid payout method ID")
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

    // ================================================
    // BANK TRANSFER VALIDATION
    // ================================================

  });