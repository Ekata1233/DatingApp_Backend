import { z } from "zod";

import {
  BusinessStatus,
  BusinessConstitution,
  PartnerStatus,
  PartnerVerificationStatus,
  OrganizerStep,
} from "@prisma/client";

// ==========================================
// BUSINESS ID VALIDATION
// ==========================================

export const organizerBusinessIdSchema = z
  .string()
  .uuid("Invalid business ID");

// ==========================================
// ORGANIZER LIST QUERY VALIDATION
// ==========================================

export const getAllOrganizersQuerySchema = z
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

    search: z
      .string()
      .trim()
      .max(200)
      .optional(),

    // Business status

    status: z
      .nativeEnum(BusinessStatus)
      .optional(),

    // Event partner account status

    accountStatus: z
      .nativeEnum(PartnerStatus)
      .optional(),

    // Business constitution

    constitution: z
      .nativeEnum(BusinessConstitution)
      .optional(),

    // Onboarding filters

    onboardingStep: z
      .nativeEnum(OrganizerStep)
      .optional(),

    onboardingCompleted: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),

    // Verification filters

    gstVerificationStatus: z
      .nativeEnum(PartnerVerificationStatus)
      .optional(),

    panVerificationStatus: z
      .nativeEnum(PartnerVerificationStatus)
      .optional(),

    mcaVerificationStatus: z
      .nativeEnum(PartnerVerificationStatus)
      .optional(),

    authorizationStatus: z
      .nativeEnum(PartnerVerificationStatus)
      .optional(),

    // Location filters

    state: z
      .string()
      .trim()
      .max(100)
      .optional(),

    // Sorting

    sortBy: z
      .enum([
        "newest",
        "oldest",
        "recently_updated",
        "brand_name",
      ])
      .default("newest"),
  })
  .strict();