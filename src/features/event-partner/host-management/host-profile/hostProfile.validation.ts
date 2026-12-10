import { z } from "zod";

import {
  HostingExperience,
  HostSkill,
} from "@prisma/client";

// ==========================================
// SUPPORTED HOST LANGUAGES
// ==========================================

export const hostLanguageSchema = z.enum([
  "Hindi",
  "English",
  "Marathi",
  "Gujarati",
  "Kannada",
  "Tamil",
  "Telugu",
  "Bengali",
]);

export const maxPortfolioPhotos = 9;

// ==========================================
// UPDATE HOST PROFILE SCHEMA
// ==========================================

export const updateHostProfileSchema = z
  .object({
    about: z
      .string()
      .trim()
      .min(1, "About you is required")
      .max(200, "About you cannot exceed 200 characters")
      .optional(),

    hostingExperience: z
      .nativeEnum(HostingExperience)
      .optional(),

    eventsHostedCount: z
      .number()
      .int("Events hosted must be an integer")
      .min(0, "Events hosted cannot be negative")
      .max(2147483647)
      .nullable()
      .optional(),

    skills: z
      .array(z.nativeEnum(HostSkill))
      .min(1, "Select at least one skill")
      .max(8, "Maximum 8 skills are allowed")
      .optional(),

    languages: z
      .array(hostLanguageSchema)
      .max(8, "Maximum 8 languages are allowed")
      .optional(),

    portfolioPhotos: z
      .array(
        z.string().trim().url("Invalid portfolio photo URL"),
      )
      .max(maxPortfolioPhotos, "Maximum 9 portfolio photos are allowed")
      .optional(),

    portfolioLink: z
      .string()
      .trim()
      .url("Invalid Instagram or portfolio URL")
      .nullable()
      .optional(),
  })
  .strict();

export const parseHostProfileForm = (body: Record<string, unknown>) => {
  const fields = { ...body };

  for (const key of ["eventsHostedCount", "skills", "languages", "portfolioPhotos"]) {
    const value = fields[key];
    if (typeof value === "string") {
      try {
        fields[key] = JSON.parse(value);
      } catch {
        // Keep malformed input for the schema to report against its field.
      }
    }
  }

  if (fields.portfolioLink === "null") {
    fields.portfolioLink = null;
  }

  return fields;
};
