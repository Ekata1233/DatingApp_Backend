import { Router } from "express";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { getOrganizerPayoutDetailsController, getOrganizerPayoutsController } from "./payout.controller";

const router = Router();

router.get(
  "/payouts",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getOrganizerPayoutsController,
);

router.get(
  "/payouts/:eventDateId",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getOrganizerPayoutDetailsController,
);

export default router;
