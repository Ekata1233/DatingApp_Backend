import { z } from "zod";

// ==========================================
// AGREEMENT ID
// ==========================================

export const organizerAgreementIdSchema =
  z.object({
    agreementId: z
      .string()
      .uuid("Invalid agreement ID"),
  });

// ==========================================
// GET ALL QUERY
// ==========================================

export const getOrganizerAgreementsQuerySchema =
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

    status: z
      .enum([
        "PENDING",
        "SUBMITTED",
        "UNDER_REVIEW",
        "APPROVED",
        "REJECTED",
      ])
      .optional(),

    signingMethod: z
      .enum([
        "AADHAAR_ESIGN",
        "MANUAL_SIGNATURE",
        "DSC",
      ])
      .optional(),

    search: z
      .string()
      .trim()
      .max(200)
      .optional(),
  });

// ==========================================
// VERIFICATION CHECKLIST
// ==========================================

const verificationChecksSchema =
  z.object({
    businessDetailsVerified:
      z.boolean(),

    documentContentVerified:
      z.boolean(),

    signatureVerified:
      z.boolean(),

    signatoryVerified:
      z.boolean(),

    stampDutyVerified:
      z.boolean(),
  }).strict();

// ==========================================
// REVIEW AGREEMENT
// ==========================================

export const reviewOrganizerAgreementSchema =
  z.object({
    status: z.enum([
      "UNDER_REVIEW",
      "APPROVED",
      "REJECTED",
    ]),

    rejectionReason: z
      .string()
      .trim()
      .min(5)
      .max(2000)
      .optional(),

    adminRemarks: z
      .string()
      .trim()
      .max(2000)
      .optional(),

    verificationChecks:
      verificationChecksSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.status === "REJECTED" &&
      !data.rejectionReason
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ["rejectionReason"],

        message:
          "Rejection reason is required",
      });
    }

    if (data.status === "APPROVED") {
      if (
        !data.verificationChecks ||
        !Object.values(
          data.verificationChecks,
        ).every(Boolean)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ["verificationChecks"],

          message:
            "Complete all verification checks before approving",
        });
      }
    }
  });