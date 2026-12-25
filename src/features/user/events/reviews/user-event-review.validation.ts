import { z } from "zod";

export const reviewBookingParamsSchema = z.object({
  bookingId: z.string().uuid(),
});

const ratingFields = {
  rating: z.number().int().min(1).max(5),
  photos: z.array(z.url({ protocol: /^https?$/ })).max(10).optional(),
};

export const eventReviewBodySchema = z.strictObject({
  ...ratingFields,
  title: z.string().trim().min(1).max(150).optional(),
  review: z.string().trim().min(1).max(2000).optional(),
});

export const organizerReviewBodySchema = z.strictObject({
  ...ratingFields,
  comment: z.string().trim().min(3).max(500).optional(),
  isAnonymous: z.boolean().optional(),
});

export const myOrganizerReviewsQuerySchema = z.strictObject({
  businessId: z.string().uuid(),
  eventId: z.string().uuid(),
  eventDateId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
