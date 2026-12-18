import { Router } from "express";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { getOrganizerDocumentsKycController, getOrganizerProfileSummaryController } from "./profile-summary.controller";

const router = Router();

router.get(
  "/documents-kyc",
  partnerAuthMiddleware,
  (req: PartnerRequest, res, next) => {
    if (req.partner?.role !== "ORGANIZER") {
      return res.status(403).json({ success: false, message: "Organizer access required" });
    }
    next();
  },
  requirePartnerRole("ORGANIZER"),
  getOrganizerDocumentsKycController,
);

router.get(
  "/profile-summary",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getOrganizerProfileSummaryController,
);

export default router;
