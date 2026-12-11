import { Router } from "express";

import {
  getAllOrganizerAttentionsController,
  getOrganizerAttentionSummaryController,
  dismissOrganizerAttentionController,
} from "./organizerAttention.controller";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";


const router = Router();

// ==========================================
// GET ALL ATTENTION ITEMS
// ==========================================

router.get(
  "/attention/get-all",
  partnerAuthMiddleware,
  getAllOrganizerAttentionsController,
);

// ==========================================
// GET ATTENTION SUMMARY
// ==========================================

router.get(
  "/attention/summary",
  partnerAuthMiddleware,
  getOrganizerAttentionSummaryController,
);



// ==========================================
// DISMISS ATTENTION
// ==========================================

router.patch(
  "/attention/:attentionId/dismiss",
  partnerAuthMiddleware,
  dismissOrganizerAttentionController,
);

export default router;