import { z } from "zod";

export const uuid = z.string().uuid();
export const resolution = z.object({
  adminNote: z.string().trim().min(1).max(2000),
}).strict();

export const reportBody = z.object({
  reason: z.enum(["FRAUD", "HARASSMENT", "SAFETY_CONCERN", "MISLEADING_INFORMATION",
    "PAYMENT_ISSUE", "INAPPROPRIATE_BEHAVIOR", "SPAM", "OTHER"]),
  description: z.string().trim().min(1).max(2000).optional(),
}).strict().refine(v => v.reason !== "OTHER" || !!v.description, {
  message: "Describe the issue when selecting OTHER",
});

export const listQuery = z.object({
  status: z.enum(["PENDING", "RESOLVED"]).optional(),
  businessId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ReportBody = z.infer<typeof reportBody>;
export type ListQuery = z.infer<typeof listQuery>;
