import { Router } from "express";


import {
  submitRegistrationDocumentController,
  getRegistrationDocumentsController,
  getRegistrationDocumentDetailsController,
} from "./businessRegistration.controller";
import { partnerAuthMiddleware } from "../../../middleware/partnerAuth.middleware";

const router = Router();

// ==========================================
// SUBMIT REGISTRATION DOCUMENT
// ==========================================

router.post(
  "/business/registration/submit",
  partnerAuthMiddleware,
  submitRegistrationDocumentController,
);

// ==========================================
// GET ALL REGISTRATION DOCUMENTS
// ==========================================

router.get(
  "/business/registration/get-all",
  partnerAuthMiddleware,
  getRegistrationDocumentsController,
);

// ==========================================
// GET REGISTRATION DOCUMENT DETAILS
// ==========================================

router.get(
  "/business/registration/:documentId/get",
  partnerAuthMiddleware,
  getRegistrationDocumentDetailsController,
);

export default router;