import { z } from "zod";

import {
  getWithdrawalsQuerySchema,
  withdrawalMethodSchema,
  withdrawalAmountSchema,
} from "../../wallet/withdrawal/withdrawal.schema";

// ======================================================
// ADMIN WITHDRAWAL FILTERS
// ======================================================

const withdrawalDateSchema = z.union([
  z.iso.date(),
  z.iso.datetime({ offset: true }),
]);
export const getAllAdminWithdrawalsQuerySchema =
  getWithdrawalsQuerySchema
    .extend({
      method: withdrawalMethodSchema.optional(),
      userId: z.uuid().optional(),
      search: z.string().trim().max(100).optional(),
      startDate: withdrawalDateSchema.optional(),
      endDate: withdrawalDateSchema.optional(),
      sortBy: z
        .enum(["newest", "oldest", "amountAsc", "amountDesc"])
        .default("newest"),
    })
    .refine(
      (q) =>
        !q.startDate ||
        !q.endDate ||
        Date.parse(q.startDate) <=
          Date.parse(q.endDate) +
            (q.endDate.length === 10 ? 86399999 : 0),
    );

// ======================================================
// ADMIN WITHDRAWAL ACTIONS
// ======================================================

const withdrawalRemarksSchema = z.string().trim().min(1).max(1000);
export const adminWithdrawalActionSchema = z.discriminatedUnion(
  "action",
  [
    z.strictObject({
      action: z.literal("approve"),
      adminRemarks: withdrawalRemarksSchema.optional(),
    }),
    z.strictObject({ action: z.literal("process") }),
    z.strictObject({
      action: z.literal("reject"),
      rejectionReason: withdrawalRemarksSchema,
    }),
    z.strictObject({
      action: z.literal("reverse"),
      confirmedFailed: z.literal(true),
      failureReason: withdrawalRemarksSchema,
    }),
    z.strictObject({
      action: z.literal("complete"),
      paidAmount: withdrawalAmountSchema,
      paymentRemarks: withdrawalRemarksSchema,
      paymentReferenceNumber: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9][A-Z0-9._/-]{2,99}$/),
      paidAt: z.iso
        .datetime({ offset: true })
        .transform((value) => new Date(value))
        .refine((value) => value <= new Date()),
    }),
  ],
);
