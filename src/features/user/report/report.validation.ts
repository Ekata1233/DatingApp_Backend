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

export const receivedQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
