import { z } from "zod";

// ==========================================
// SIGNING METHOD
// ==========================================

export const agreementSigningMethodSchema =
  z.enum([
    "AADHAAR_ESIGN",
    "MANUAL_SIGNATURE",
    "DSC",
  ]);

// ==========================================
// SUBMIT AGREEMENT
// ==========================================

export const submitAgreementSchema = z.object({
  signingMethod:
    agreementSigningMethodSchema,

  signatoryName: z
    .string()
    .trim()
    .min(2, "Signatory name is required")
    .max(150),

  designation: z
    .string()
    .trim()
    .min(2, "Designation is required")
    .max(100),

  hasAcceptedAgreement: z
    .union([
      z.boolean(),
      z.enum(["true", "false"]),
    ])
    .transform(
      (value) =>
        value === true ||
        value === "true",
    )
    .refine(
      (value) => value === true,
      {
        message:
          "You must accept the partner agreement",
      },
    ),
}).strict();