import {
  Router,
  RequestHandler,
} from "express";

import {
  getAdminRegistrationDocumentsController,
  getAdminRegistrationDocumentDetailsController,
  reviewRegistrationDocumentController,
} from "./adminBusinessRegistration.controller";

// ==========================================
// ADMIN REGISTRATION ROUTES
// ==========================================

export const createAdminBusinessRegistrationRouter = (
  adminAuthMiddleware: RequestHandler,
) => {
  const router = Router();

  router.get(
    "/business-registration/get-all",

    adminAuthMiddleware,

    getAdminRegistrationDocumentsController,
  );

  router.get(
    "/business-registration/:documentId/get",

    adminAuthMiddleware,

    getAdminRegistrationDocumentDetailsController,
  );

  router.patch(
    "/business-registration/:documentId/review",

    adminAuthMiddleware,

    reviewRegistrationDocumentController,
  );

  return router;
};