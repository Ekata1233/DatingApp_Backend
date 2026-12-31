import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { createEventReview, createOrganizerReview, getMyOrganizerReviews } from "./user-event-review.service";
import { ReviewBooking, UserEventReviewError } from "./user-event-review.types";
import {
  eventReviewBodySchema,
  myOrganizerReviewsQuerySchema,
  organizerReviewBodySchema,
  reviewBookingParamsSchema,
} from "./user-event-review.validation";

const submitReview = <Input>(
  schema: ZodType<Input>,
  createReview: (booking: ReviewBooking, input: Input) => Promise<unknown>,
) => async (req: Request & { user?: { id: string } }, res: Response) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  const params = reviewBookingParamsSchema.safeParse(req.params);
  if (!params.success) {
    return res.status(400).json({ success: false, message: "Invalid booking ID" });
  }

  const body = schema.safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid review details",
      errors: body.error.issues,
    });
  }

  try {
    const data = await createReview({ bookingId: params.data.bookingId, userId }, body.data);
    return res.status(201).json({ success: true, message: "Review submitted successfully", data });
  } catch (error) {
    if (error instanceof UserEventReviewError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "You have already submitted this review for this event date",
      });
    }

    console.error("Failed to submit user event review:", error);
    return res.status(500).json({ success: false, message: "Failed to submit review" });
  }
};

export const createEventReviewController = submitReview(eventReviewBodySchema, createEventReview);
export const createOrganizerReviewController = submitReview(
  organizerReviewBodySchema,
  createOrganizerReview,
);

export const getMyOrganizerReviewsController = async (
  req: Request & { user?: { id: string } },
  res: Response,
  next: NextFunction,
) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  const query = myOrganizerReviewsQuerySchema.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({ success: false, errors: query.error.issues });
  }

  try {
    const data = await getMyOrganizerReviews(userId, query.data);
    return res.set("Cache-Control", "no-store").json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};
