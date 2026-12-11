import { z } from "zod";
import { payoutStatuses, type OrganizerPayoutDetailsParams, type OrganizerPayoutQuery } from "./payout.types";

export const organizerPayoutQuerySchema = z.object({
  status: z.enum(["all", ...payoutStatuses]).default("all"),
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive()).optional().default(1),
  limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().min(1).max(100)).optional().default(20),
}) satisfies z.ZodType<OrganizerPayoutQuery>;

export const organizerPayoutDetailsParamsSchema = z.object({
  eventDateId: z.string().uuid(),
}) satisfies z.ZodType<OrganizerPayoutDetailsParams>;
