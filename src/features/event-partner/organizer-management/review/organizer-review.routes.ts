import { Router } from "express";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { getOrganizerReviewsController, replyToOrganizerReviewController } from "./organizer-review.controller";

const router = Router();
const organizerAccess = [partnerAuthMiddleware, requirePartnerRole("ORGANIZER")];

router.get("/reviews", organizerAccess, getOrganizerReviewsController);
router.post("/reviews/:reviewId/reply", organizerAccess, replyToOrganizerReviewController);

export default router;
