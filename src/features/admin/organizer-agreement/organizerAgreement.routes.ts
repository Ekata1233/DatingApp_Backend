import { Router } from "express";

import {
  getAllOrganizerAgreementsController,
  getOrganizerAgreementDetailsController,
  reviewOrganizerAgreementController,
} from "./organizerAgreement.controller";

const router = Router();

// ==========================================
// GET ALL ORGANIZER AGREEMENTS
// ==========================================

router.get(
  "/organizer-agreements/get-all",
  getAllOrganizerAgreementsController,
);

// ==========================================
// GET ORGANIZER AGREEMENT DETAILS
// ==========================================

router.get(
  "/organizer-agreements/:agreementId/get",
  getOrganizerAgreementDetailsController,
);

// ==========================================
// REVIEW ORGANIZER AGREEMENT
// ==========================================

router.patch(
  "/organizer-agreements/:agreementId/review",
  reviewOrganizerAgreementController,
);

export default router;