import { z } from "zod";

// ==========================================
// CREATE OR UPDATE VALIDATION
// ==========================================

export const savePartnerAgreementSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Agreement title is required")
      .max(200)
      .optional(),

    content: z
      .string()
      .trim()
      .min(1, "Agreement content is required")
      .max(500000)
      .optional(),

    isActive: z
      .boolean()
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.title !== undefined ||
      data.content !== undefined ||
      data.isActive !== undefined,
    {
      message: "At least one field is required",
    },
  );