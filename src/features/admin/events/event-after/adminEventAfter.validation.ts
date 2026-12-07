import { z } from "zod";

// ==========================================
// AFTER EVENT STEP VALIDATION
// ==========================================

export const adminEventAfterStepSchema = z
  .object({
    icon: z
      .string()
      .trim()
      .min(1, "Icon is required")
      .max(100),

    title: z
      .string()
      .trim()
      .min(1, "Title is required")
      .max(200),

    description: z
      .string()
      .trim()
      .min(1, "Description is required")
      .max(1000),

    sortOrder: z
      .number()
      .int()
      .min(1, "Sort order must be at least 1"),
  })
  .strict();

// ==========================================
// AFTER EVENT STEPS ARRAY
// ==========================================

const afterEventStepsSchema = z
  .array(adminEventAfterStepSchema)
  .min(1, "At least one step is required")
  .max(20, "Maximum 20 steps are allowed")
  .superRefine((steps, ctx) => {
    const sortOrders = new Set<number>();

    steps.forEach((step, index) => {
      if (sortOrders.has(step.sortOrder)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: [index, "sortOrder"],

          message: "Duplicate sort order is not allowed",
        });
      }

      sortOrders.add(step.sortOrder);
    });
  });

// ==========================================
// PRIVACY MESSAGE VALIDATION
// ==========================================

const privacyMessageSchema = z
  .string()
  .trim()
  .min(1, "Privacy message is required")
  .max(1000)
  .nullable();

// ==========================================
// CREATE AFTER EVENT SECTION
// ==========================================

export const createAdminEventAfterSchema = z
  .object({
    afterEventPrivacyMessage:
      privacyMessageSchema.optional(),

    afterEventSteps: afterEventStepsSchema,

    isActive: z.boolean().default(true),
  })
  .strict();

// ==========================================
// UPDATE AFTER EVENT SECTION
// ==========================================

export const updateAdminEventAfterSchema = z
  .object({
    afterEventPrivacyMessage:
      privacyMessageSchema.optional(),

    afterEventSteps:
      afterEventStepsSchema.optional(),

    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.afterEventPrivacyMessage !== undefined ||
      data.afterEventSteps !== undefined ||
      data.isActive !== undefined,
    {
      message: "At least one field is required",
    },
  );

// ==========================================
// TOGGLE ACTIVE STATUS
// ==========================================

export const toggleAdminEventAfterSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

// ==========================================
// TYPES
// ==========================================

export type AdminEventAfterStepInput = z.infer<
  typeof adminEventAfterStepSchema
>;

export type CreateAdminEventAfterInput = z.infer<
  typeof createAdminEventAfterSchema
>;

export type UpdateAdminEventAfterInput = z.infer<
  typeof updateAdminEventAfterSchema
>;

export type ToggleAdminEventAfterInput = z.infer<
  typeof toggleAdminEventAfterSchema
>;