import type { z } from "zod";
import type {
  eventReviewBodySchema,
  myOrganizerReviewsQuerySchema,
  organizerReviewBodySchema,
} from "./user-event-review.validation";

export type EventReviewInput = z.infer<typeof eventReviewBodySchema>;
export type OrganizerReviewInput = z.infer<typeof organizerReviewBodySchema>;

export interface ReviewBooking {
  bookingId: string;
  userId: string;
}

export class UserEventReviewError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "UserEventReviewError";
  }
}

export type MyOrganizerReviewsQuery = z.infer<typeof myOrganizerReviewsQuerySchema>;
