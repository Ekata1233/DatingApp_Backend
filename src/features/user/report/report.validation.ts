import { z } from "zod";

export const reportIdSchema = z.string().uuid();
export const reportReasonSchema = z.enum([
  "FINANCIAL_FRAUD",
  "FAKE_IDENTITY",
  "EMOTIONAL_FRAUD",
  "HARASSMENT",
  "SUSPICIOUS",
]);

export const createUserReportValidation = z.object({
  reportedId: z.string().uuid().toLowerCase(),
  reason: reportReasonSchema,
  description: z.string().trim().max(300).nullish(),
  alsoBlock: z.boolean().default(false),
}).strict();

export type CreateReportInput = z.infer<typeof createUserReportValidation>;
