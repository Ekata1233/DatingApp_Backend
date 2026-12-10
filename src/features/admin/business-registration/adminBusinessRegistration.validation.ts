import { z } from "zod";

import {
  BusinessRegistrationDocumentType,
  BusinessDocumentVerificationStatus,
} from "@prisma/client";

// ==========================================
// DOCUMENT ID
// ==========================================

export const adminRegistrationDocumentIdSchema =
  z.string().uuid("Invalid document ID");

// ==========================================
// GET ALL DOCUMENTS
// ==========================================

export const getAdminRegistrationDocumentsQuerySchema =
  z.object({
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

    businessId: z.string().uuid().optional(),

    documentType: z
      .nativeEnum(BusinessRegistrationDocumentType)
      .optional(),

    status: z
      .nativeEnum(BusinessDocumentVerificationStatus)
      .optional(),

    search: z
      .string()
      .trim()
      .max(200)
      .optional(),
  })
  .strict();

// ==========================================
// ADMIN REVIEW
// ==========================================

export const reviewRegistrationDocumentSchema =
  z.discriminatedUnion("status", [
    // Under review

    z.object({
      status: z.literal("UNDER_REVIEW"),

      adminNote: z
        .string()
        .trim()
        .max(2000)
        .optional(),
    }).strict(),

    // Verified

    z.object({
      status: z.literal("VERIFIED"),

      registeredName: z
        .string()
        .trim()
        .min(1)
        .max(300),

      registeredAt: z
        .string()
        .date()
        .refine(
          (value) =>
            new Date(value).getTime() <= Date.now(),
          "Registration date cannot be in the future",
        ),

      companyStatus: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .optional(),

      registrar: z
        .string()
        .trim()
        .max(200)
        .optional(),

      directorsOrPartners: z
        .array(
          z.string().trim().min(1).max(200),
        )
        .max(100)
        .optional(),

      isNameMatched: z.literal(true),

      enterpriseType: z
        .string()
        .trim()
        .max(100)
        .optional(),

      majorActivity: z
        .string()
        .trim()
        .max(200)
        .optional(),

      adminNote: z
        .string()
        .trim()
        .max(2000)
        .optional(),
    }).strict(),

    // Rejected

    z.object({
      status: z.literal("REJECTED"),

      rejectionReason: z
        .string()
        .trim()
        .min(3, "Rejection reason is required")
        .max(2000),

      adminNote: z
        .string()
        .trim()
        .max(2000)
        .optional(),
    }).strict(),
  ]);