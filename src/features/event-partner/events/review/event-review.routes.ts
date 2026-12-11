import { Router } from "express";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { getEventReviewsController } from "./event-review.controller";

const router = Router();

router.get(
  "/events/:eventId/reviews",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getEventReviewsController,
);

export default router;
