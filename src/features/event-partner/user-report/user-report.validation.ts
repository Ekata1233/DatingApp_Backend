import { z } from "zod";

export const sendUserReportSchema = z.object({
  eventId: z.string().uuid(),
  eventDateId: z.string().uuid(),
  incidentType: z.enum([
    "GUEST_MISCONDUCT_HARASSMENT",
    "INJURY_OR_MEDICAL",
    "TICKET_MISUSE",
    "VENUE_SAFETY_CONCERN",
    "PROPERTY_DAMAGE",
    "OTHER",
  ]),
  guestId: z.preprocess(value => value === "" ? null : value, z.string().uuid().nullish()),
  details: z.string().trim().min(1),
}).strict();

export type SendUserReportDTO = z.infer<typeof sendUserReportSchema>;
