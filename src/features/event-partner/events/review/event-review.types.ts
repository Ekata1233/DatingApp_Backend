import type { z } from "zod";
import type { eventReviewQuerySchema } from "./event-review.validation";

export type GetEventReviewsInput = z.infer<typeof eventReviewQuerySchema> & {
  eventId: string;
  businessId: string;
};
