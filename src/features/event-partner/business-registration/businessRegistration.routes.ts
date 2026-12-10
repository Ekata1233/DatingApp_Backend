import {
  Router,
  RequestHandler,
} from "express";

import {
  submitRegistrationDocumentController,
  getRegistrationDocumentsController,
  getRegistrationDocumentDetailsController,
} from "./businessRegistration.controller";

// ==========================================
// ORGANIZER REGISTRATION ROUTES
// ==========================================

export const createBusinessRegistrationRouter = (
  partnerAuthMiddleware: RequestHandler,
) => {
  const router = Router();

  router.post(
    "/business/registration/submit",

    partnerAuthMiddleware,

    submitRegistrationDocumentController,
  );

  router.get(
    "/business/registration/get-all",

    partnerAuthMiddleware,

    getRegistrationDocumentsController,
  );

  router.get(
    "/business/registration/:documentId/get",

    partnerAuthMiddleware,

    getRegistrationDocumentDetailsController,
  );

  return router;
};