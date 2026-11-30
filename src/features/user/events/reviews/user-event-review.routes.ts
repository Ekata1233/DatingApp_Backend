import { Router } from "express";
import authMiddleware from "../../../../middleware/auth.middleware";
import {
  createEventReviewController,
  createOrganizerReviewController,
} from "./user-event-review.controller";

const router = Router();

router.post("/events/bookings/:bookingId/reviews/event", authMiddleware, createEventReviewController);
router.post(
  "/events/bookings/:bookingId/reviews/organizer",
  authMiddleware,
  createOrganizerReviewController,
);

export default router;
