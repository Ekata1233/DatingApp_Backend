import { Router } from "express";

import {
  savePartnerAgreementController,
  getPartnerAgreementController,
} from "./partnerAgreement.controller";

const router = Router();

// ==========================================
// CREATE OR UPDATE PARTNER AGREEMENT
// ==========================================

router.patch(
  "/partner-agreement/create",
  savePartnerAgreementController,
);

// ==========================================
// GET PARTNER AGREEMENT
// ==========================================

router.get(
  "/partner-agreement/get",
  getPartnerAgreementController,
);

export default router;