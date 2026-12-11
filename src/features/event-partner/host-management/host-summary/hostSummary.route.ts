import { Router } from "express";


import {
  getHostSummaryController,
} from "./hostSummary.controller";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";

const router = Router();

// =====================================================
// HOST DASHBOARD SUMMARY
// =====================================================

router.get(
  "/host-summary",
  partnerAuthMiddleware,
  requirePartnerRole("HOST"),
  getHostSummaryController,
);

export default router;