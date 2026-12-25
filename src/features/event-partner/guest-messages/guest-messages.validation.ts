import { z } from "zod";

export const templates = {
  PICKUP_REMINDER: "Hi all! Pickup is at the meeting point 15 min before start. Look for the Welvors flag — your host will scan tickets there.",
  RUNNING_LATE: "Hi all! Your host is running late. Please wait at the meeting point. We'll share an update shortly.",
  VENUE_UPDATE: "Hi all! Please check the venue directions in your event details before you leave. Your host will meet you at the entrance.",
  WEATHER_UPDATE: "Hi all! Please check the local forecast before leaving and bring weather-appropriate clothing.",
  THANK_YOU: "Thank you for joining us! We hope you had a great time and would love to hear your feedback.",
};

export const guestMessageQuerySchema = z.object({
  eventId: z.string().uuid(),
  eventDateId: z.string().uuid().optional(),
});

const templateKeys = Object.keys(templates) as [
  keyof typeof templates,
  ...(keyof typeof templates)[],
];

export const sendGuestMessageSchema = z.object({
  template: z.enum(templateKeys).optional(),
  message: z.string().trim().min(1).max(500).optional(),
}).strict().refine(input => input.message || input.template);
