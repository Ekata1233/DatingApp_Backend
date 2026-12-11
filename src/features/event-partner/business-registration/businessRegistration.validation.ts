
import { z } from "zod";

import {
  BusinessRegistrationDocumentType,
  BusinessDocumentVerificationStatus,
} from "@prisma/client";

// ==========================================
// DOCUMENT ID
// ==========================================

export const registrationDocumentIdSchema = z
  .string()
  .uuid("Invalid registration document ID");

// ==========================================
// REGISTRATION NUMBER PATTERNS
// ==========================================

const registrationPatterns = {
  CIN: /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/,

  LLPIN: /^[A-Z]{3}-\d{4}$/,

  UDYAM: /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/,
};

// ==========================================
// SUBMIT REGISTRATION DOCUMENT
// ==========================================

export const submitRegistrationDocumentSchema = z
  .object({
    documentType: z.nativeEnum(
      BusinessRegistrationDocumentType,
    ),

    registrationNumber: z
      .string()
      .trim()
      .min(1, "Registration number is required")
      .max(50)
      .transform((value) => value.toUpperCase()),
  })
  .strict()
  .superRefine((data, ctx) => {
    const pattern =
      registrationPatterns[data.documentType];

    if (!pattern.test(data.registrationNumber)) {
      ctx.addIssue({
        code: "custom",

        path: ["registrationNumber"],

        message: `Invalid ${data.documentType} registration number`,
      });
    }
  });

// ==========================================
// GET ALL REGISTRATION DOCUMENTS
// ==========================================

export const getRegistrationDocumentsQuerySchema = z
  .object({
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

    documentType: z
      .nativeEnum(BusinessRegistrationDocumentType)
      .optional(),

    status: z
      .nativeEnum(BusinessDocumentVerificationStatus)
      .optional(),
  })
  .strict();