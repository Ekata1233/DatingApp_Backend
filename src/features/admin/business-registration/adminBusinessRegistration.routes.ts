import { Router } from "express";

import {
  getAdminRegistrationDocumentsController,
  getAdminRegistrationDocumentDetailsController,
  reviewRegistrationDocumentController,
} from "./adminBusinessRegistration.controller";

const router = Router();

// ==========================================
// GET ALL REGISTRATION DOCUMENTS
// ==========================================

router.get(
  "/business-registration/get-all",
  getAdminRegistrationDocumentsController,
);

// ==========================================
// GET REGISTRATION DOCUMENT DETAILS
// ==========================================

router.get(
  "/business-registration/:documentId/get",
  getAdminRegistrationDocumentDetailsController,
);

// ==========================================
// REVIEW REGISTRATION DOCUMENT
// ==========================================

router.patch(
  "/business-registration/:documentId/review",
  reviewRegistrationDocumentController,
);

export default router;