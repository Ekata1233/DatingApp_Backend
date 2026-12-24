import { ReportStatus } from "@prisma/client";
import { z } from "zod";

export const sendUserReportSchema = z.object({
  eventId: z.string().uuid().optional(),
  eventDateId: z.string().uuid().optional(),
  incidentType: z.enum([
    "GUEST_MISCONDUCT_HARASSMENT",
    "INJURY_OR_MEDICAL",
    "TICKET_MISUSE",
    "VENUE_SAFETY_CONCERN",
    "PROPERTY_DAMAGE",
    "OTHER",
  ]),
  guestId: z.preprocess(value => value === "" ? null : value, z.string().uuid().nullish()),
  userId: z.preprocess(value => value === "" ? null : value, z.string().uuid().nullish()),
  ticketId: z.preprocess(value => value === "" ? null : value, z.string().trim().min(1).max(50).nullish()),
  details: z.string().trim().min(1),
}).strict()
  .refine(v => !(v.userId && v.guestId), "Use userId or guestId, not both")
  .refine(v => Boolean(v.userId || v.guestId) === Boolean(v.ticketId),
    "Select a user and ticket together")
  .refine(v => v.ticketId || (v.eventId && v.eventDateId),
    "eventId and eventDateId are required when no guest is selected");

export type SendUserReportDTO = z.infer<typeof sendUserReportSchema>;

export const reportFiltersSchema = z.object({
  status: z.nativeEnum(ReportStatus).optional(),
  eventId: z.string().uuid().optional(),
  eventDateId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  ticketId: z.string().trim().regex(/^[A-Za-z0-9-]{1,50}$/).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

export type ReportFilters = z.infer<typeof reportFiltersSchema>;
