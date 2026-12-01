import { Router } from "express";

import {
    confirmCheckInController,
    checkOutController,
    getCheckInGuestsController,
    getCheckInSummaryController,
  verifyCheckInController,
} from "./check-in.controller";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";


const router = Router();

// ==========================================
// VERIFY EVENT TICKET
// ==========================================

router.post(
  ["/check-in/verify", "/events/:eventId/check-in/verify"],
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  verifyCheckInController
);


// ==========================================
// 1. GET CHECK-IN SUMMARY
// ==========================================

router.get(
  "/events/:eventId/check-in/summary",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getCheckInSummaryController
);

// ==========================================
// 2. GET CHECK-IN GUEST LIST
// ==========================================

router.get(
  "/events/:eventId/check-in/guests",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getCheckInGuestsController
);


// ==========================================
// 4. CONFIRM GUEST CHECK-IN
// ==========================================

router.post(
  "/events/:eventId/check-in/confirm",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  confirmCheckInController
);

router.post(
  "/events/:eventId/check-out",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  checkOutController
);

export default router;
