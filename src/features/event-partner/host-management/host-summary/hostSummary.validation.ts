import { z } from "zod";

export const hostSummaryQuerySchema = z.object({
  eventDateId: z
    .string()
    .uuid("Invalid event date ID")
    .optional(),
});