import { Router } from "express";
import authMiddleware from "../../../../middleware/auth.middleware";
import { followOrganizerController, unfollowOrganizerController } from "./organizer-follow.controller";

const router = Router();

router.route("/organizer/:businessId/follow")
  .post(authMiddleware, followOrganizerController)
  .delete(authMiddleware, unfollowOrganizerController);

export default router;
