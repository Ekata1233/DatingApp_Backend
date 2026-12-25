import { Router } from "express";
import authMiddleware from "../../../../middleware/auth.middleware";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import {
  createHostReviewController,
  getHostReviewsController,
  getMyHostReviewsController,
} from "./host-review.controller";

export const userHostReviewRoutes = Router();
export const hostReviewRoutes = Router();

userHostReviewRoutes.post(
  "/events/bookings/:bookingId/reviews/host",
  authMiddleware,
  createHostReviewController,
);

userHostReviewRoutes.get("/host-reviews/me", authMiddleware, getMyHostReviewsController);
userHostReviewRoutes.get("/hosts/:hostId/reviews", authMiddleware, getHostReviewsController);

hostReviewRoutes.get(
  "/reviews",
  partnerAuthMiddleware,
  requirePartnerRole("HOST"),
  getHostReviewsController,
);
