import { z } from "zod";

// ==========================================
// ADMIN USER MATCHES QUERY
// ==========================================

export const adminUserMatchesQuerySchema = z.object({
  subType: z
    .enum([
      "matches",
      "likes",
      "roses",
      "superlikes",
      "compliments",
      "incoming",
      "expired",
      "unmatched",
    ])
    .default("matches"),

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

  search: z
    .string()
    .trim()
    .max(100)
    .optional(),
});

// ==========================================
// WALLET TRANSACTION TYPES
// ==========================================

const walletTransactionTypes = {
  coins: [
    "DEPOSIT",
    "WITHDRAW",
    "REFUND",
    "PURCHASE",
    "REWARD",
    "PACKAGE_BONUS",
  ],

  roses: [
    "PACKAGE_CREDIT",
    "PURCHASE",
    "PACKAGE_SEND",
    "PURCHASE_SEND",
    "REFUND",
    "ADMIN_CREDIT",
    "ADMIN_DEBIT",
  ],

  compliments: [
    "PACKAGE_CREDIT",
    "PURCHASE",
    "PACKAGE_SEND",
    "PURCHASE_SEND",
    "REFUND",
    "ADMIN_CREDIT",
    "ADMIN_DEBIT",
  ],

  boosts: [
    "PACKAGE_CREDIT",
    "PURCHASE",
    "USE",
    "REFUND",
    "EXPIRE",
    "ADMIN_ADD",
    "ADMIN_REMOVE",
  ],

  date_plans: [
    "PACKAGE_CREDIT",
    "USAGE",
    "EXPIRED",
    "ADMIN_ADJUSTMENT",
    "REFUND",
  ],
};

// ==========================================
// ADMIN USER WALLET QUERY VALIDATION
// ==========================================

export const adminUserWalletQuerySchema = z
  .object({
    type: z.literal("wallet").default("wallet"),

    subType: z
      .enum([
        "coins",
        "roses",
        "compliments",
        "boosts",
        "date_plans",
      ])
      .default("coins"),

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

    transactionType: z.string().trim().optional(),

    status: z
      .enum(["PENDING", "SUCCESS", "FAILED"])
      .optional(),

    startDate: z.iso.date().optional(),

    endDate: z.iso.date().optional(),
  })
  .superRefine((data, ctx) => {
    // Validate transaction type based on subType

    if (
      data.transactionType &&
      !walletTransactionTypes[data.subType].includes(
        data.transactionType,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["transactionType"],
        message: "Invalid transaction type for selected wallet",
      });
    }

    // Only coins have transaction status

    if (data.status && data.subType !== "coins") {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "Status filter is only supported for coins",
      });
    }

    // Validate date range

    if (
      data.startDate &&
      data.endDate &&
      data.startDate > data.endDate
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date must be after or equal to start date",
      });
    }
  });

  export const adminUserPackageQuerySchema = z.object({
  type: z.literal("package").default("package"),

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
});



// ==========================================
// ADMIN USER GIFTS QUERY VALIDATION
// ==========================================

export const adminUserGiftsQuerySchema =
  z.object({
    type: z.literal("gifts"),

    sentPage: z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .default(1),

    receivedPage: z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .default(1),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),
  });


import {
  EventBookingStatus,
  EventDurationType,
} from "@prisma/client";

// ==========================================
// ADMIN USER EVENTS QUERY VALIDATION
// ==========================================

export const adminUserEventsQuerySchema =
  z.object({
    type: z.literal("events"),

    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .default(1),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),

    status: z
      .nativeEnum(EventBookingStatus)
      .optional(),

    eventDurationType: z
      .nativeEnum(EventDurationType)
      .optional(),
  });