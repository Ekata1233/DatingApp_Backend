import type { z } from "zod";
import type { createHostReviewSchema, reviewQuerySchema } from "./host-review.validation";

export type HostReviewInput = z.infer<typeof createHostReviewSchema>;
export type ReviewQuery = z.infer<typeof reviewQuerySchema>;

export type ReviewScope = { userId: string } | { hostId: string };

export interface ReviewCard {
  id: string;
  hostId: string;
  hostName: string;
  hostPhotoUrl: string | null;
  eventId: string;
  eventDateId: string;
  eventTitle: string | null;
  reviewerName: string | null;
  rating: number;
  comment: string | null;
  isAnonymous: boolean;
  isVerifiedGuest: boolean;
  reply: string | null;
  repliedAt: Date | null;
  createdAt: Date;
}

export class HostReviewError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = "HostReviewError";
  }
}
