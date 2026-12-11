import { Router } from "express";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { getOrganizerProfileSummaryController } from "./profile-summary.controller";

const router = Router();

router.get(
  "/profile-summary",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getOrganizerProfileSummaryController,
);

export default router;
