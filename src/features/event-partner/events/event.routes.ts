import { Router } from "express";

import {
  saveEventController,
  getAllEventsController,
  getEventByIdController,
  deleteEventController,
  submitEventController,
  publishEventController,
  completeEventController,
  pauseEventController,
  cancelEventController,
  
} from "./event.controller";

import { partnerAuthMiddleware } from "../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../middleware/partnerRole.middleware";
import { cancelReactivationController, completeReactivationController, createReactivationController, getAllReactivationsController, getReactivationByIdController, pauseReactivationController, publishReactivationController, submitReactivationController, updateReactivationController } from "./event.reactivation.controller";
import authMiddleware from "../../../middleware/auth.middleware";

const router = Router();

const organizerAccess = [partnerAuthMiddleware, requirePartnerRole("ORGANIZER")];

// CREATE EVENT
router.post(
  "/events/create",
  organizerAccess,
  saveEventController
);

// UPDATE EVENT BY ID
router.patch(
  "/events/:eventId/update",
  organizerAccess,
  saveEventController
);

// GET ALL
router.get(
  "/events/get-all",
  organizerAccess,
  getAllEventsController
);

// GET BY ID
router.get(
  "/events/:eventId/get",
  organizerAccess,
  getEventByIdController
);

router.patch(
  "/events/:eventId/submit",
  organizerAccess,
  submitEventController
);

// PUBLISH APPROVED EVENT
router.patch(
  "/events/:eventId/publish",
  organizerAccess,
  publishEventController
);
// Pause published event
router.patch(
  "/events/:eventId/pause",
  organizerAccess,
  pauseEventController
);
// Complete event occurrence
router.patch(
  "/events/:eventId/complete",
  organizerAccess,
  completeEventController
);

// ======================================================
// CANCEL NORMAL EVENT
// ======================================================

router.patch(
  "/events/:eventId/cancel",
  organizerAccess,
  cancelEventController,
);
// SOFT DELETE
router.delete(
  "/events/:eventId/delete",
  organizerAccess,
  deleteEventController
);





// ======================================================
// EVENT REACTIVATION ROUTES
// ======================================================

// Create draft

router.post(
  "/events/:eventId/reactivate/create",
  organizerAccess,
  createReactivationController
);

// Update proposed dates

router.patch(
  "/events/:eventId/reactivate/:reactivationId/update",
  organizerAccess,
  updateReactivationController
);

// Get all reactivations

router.get(
  "/events/:eventId/reactivate/get-all",
  organizerAccess,
  getAllReactivationsController
);

// Get reactivation details

router.get(
  "/events/:eventId/reactivate/:reactivationId/get",
  organizerAccess,
  getReactivationByIdController
);

// Submit to admin

router.patch(
  "/events/:eventId/reactivate/:reactivationId/submit",
  organizerAccess,
  submitReactivationController
);

// Publish approved reactivation

router.patch(
  "/events/:eventId/reactivate/:reactivationId/publish",
  organizerAccess,
  publishReactivationController
);

// ======================================================
// PAUSE REACTIVATED EVENT
// ======================================================

router.patch(
  "/events/:eventId/reactivate/:reactivationId/pause",
  organizerAccess,
  pauseReactivationController,
);

// ======================================================
// COMPLETE REACTIVATED EVENT
// ======================================================

router.patch(
  "/events/:eventId/reactivate/:reactivationId/complete",
  organizerAccess,
  completeReactivationController,
);

// ======================================================
// CANCEL REACTIVATED EVENT
// ======================================================

router.patch(
  "/events/:eventId/reactivate/:reactivationId/cancel",
  organizerAccess,
  cancelReactivationController,
);

export default router;