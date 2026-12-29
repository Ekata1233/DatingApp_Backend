import { Router } from "express";
import { downloadPayout } from "./payout.download";
import { payoutDownloadAuth } from "./payout.link";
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
  "/payouts/export",
  payoutDownloadAuth,
  requirePartnerRole("ORGANIZER"),
  downloadPayout,
);

router.get(
  "/payouts/:eventDateId/download",
  payoutDownloadAuth,
  requirePartnerRole("ORGANIZER"),
  downloadPayout,
);

router.get(
  "/payouts/:eventDateId",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getOrganizerPayoutDetailsController,
);

export default router;
