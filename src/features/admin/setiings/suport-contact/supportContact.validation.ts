import { z } from "zod";

import {
  PartnerSupportContactType,
} from "@prisma/client";

// ==========================================
// CREATE SUPPORT CONTACT SCHEMA
// ==========================================

export const createSupportContactSchema = z
  .object({
    type: z.nativeEnum(PartnerSupportContactType),

    title: z
      .string()
      .trim()
      .min(1, "Title is required")
      .max(150),

    contactName: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional(),

    phoneNumber: z
      .string()
      .trim()
      .regex(
        /^[0-9]{7,15}$/,
        "Invalid phone number",
      ),

    countryCode: z
      .string()
      .trim()
      .regex(
        /^\+[1-9][0-9]{0,2}$/,
        "Invalid country code",
      )
      .optional(),

    availableDays: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional(),

    availableTime: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional(),

    description: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional(),

    is24x7: z.boolean().optional(),

    isActive: z.boolean().optional(),

    sortOrder: z
      .number()
      .int()
      .min(0)
      .optional(),
  })
  .strict();

// ==========================================
// UPDATE SUPPORT CONTACT SCHEMA
// ==========================================

export const updateSupportContactSchema =
  createSupportContactSchema
    .partial()
    .refine(
      (data) => Object.keys(data).length > 0,
      {
        message:
          "At least one field is required to update",
      },
    );

// ==========================================
// SUPPORT CONTACT ID SCHEMA
// ==========================================

export const supportContactIdSchema = z.object({
  id: z.string().uuid("Invalid support contact ID"),
});

// ==========================================
// GET ALL SUPPORT CONTACTS QUERY
// ==========================================

export const getSupportContactsQuerySchema =
  z.object({
    type: z
      .nativeEnum(PartnerSupportContactType)
      .optional(),

    isActive: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  });