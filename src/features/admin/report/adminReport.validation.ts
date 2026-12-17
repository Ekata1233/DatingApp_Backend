import { z } from "zod";
import { reportReasonSchema } from "../../user/report/report.validation";

export const reportQuery = z.object({
  status: z.enum(["PENDING", "UNDER_REVIEW", "VERIFIED", "REJECTED"]).optional(),
  reason: reportReasonSchema.optional(),
  reporterId: z.string().uuid().optional(),
  reportedId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const reviewReport = z.object({
  status: z.enum(["UNDER_REVIEW", "VERIFIED", "REJECTED"]),
  adminNote: z.string().trim().nullish(),
}).strict();

export type ReportQuery = z.infer<typeof reportQuery>;
export type ReviewInput = z.infer<typeof reviewReport>;
