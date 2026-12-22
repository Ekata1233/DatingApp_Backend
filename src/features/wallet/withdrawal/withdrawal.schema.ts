import { Prisma } from "@prisma/client";
import { z } from "zod";

// ======================================================
// WITHDRAWAL STATUS AND PAYMENT METHOD
// ======================================================

export const withdrawalStatusSchema = z.enum([
  "PENDING",
  "APPROVED",
  "PROCESSING",
  "PROCESSED",
  "REJECTED",
  "FAILED",
  "REVERSED",
]);
export const withdrawalMethodSchema = z.enum(["BANK_ACCOUNT", "UPI"]);

// ======================================================
// WITHDRAWAL DETAILS AND HISTORY
// ======================================================

export const withdrawalIdSchema = z.object({ withdrawalId: z.uuid() });
export const getWithdrawalsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: withdrawalStatusSchema.optional(),
});

// ======================================================
// WITHDRAWAL AMOUNT AND PREVIEW
// ======================================================

export const withdrawalAmountSchema = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/))
  .transform((value) => new Prisma.Decimal(value))
  .refine((value) => value.gt(0));
export const withdrawalPreviewSchema = z.strictObject({
  amount: withdrawalAmountSchema,
});

// ======================================================
// CREATE WITHDRAWAL REQUEST
// ======================================================

const withdrawalRequestBaseSchema = withdrawalPreviewSchema.extend({
  idempotencyKey: z.string().trim().min(8).max(128),
});
const withdrawalBankNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(150)
  .regex(/^[\p{L}\p{M} .&'()-]+$/u);
export const createWithdrawalSchema = z.discriminatedUnion("method", [
  withdrawalRequestBaseSchema.extend({
    method: z.literal("BANK_ACCOUNT"),
    accountHolderName: withdrawalBankNameSchema,
    bankName: withdrawalBankNameSchema,
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{9,18}$/),
    ifscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
  }),
  withdrawalRequestBaseSchema.extend({
    method: z.literal("UPI"),
    upiId: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9._-]{1,63}@[a-z][a-z0-9]{1,63}$/),
  }),
]);
