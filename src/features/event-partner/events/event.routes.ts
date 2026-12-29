import { Router } from "express";
import { shareEventController } from "./event.share";

import {
  getCheckedInUsersController,
  saveEventController,
  getAllEventsController,
  getEventByIdController,
  deleteEventController,
  submitEventController,
  publishEventController,
  completeEventController,
  pauseEventController,
  cancelEventController,
  resumeEventController,
  
} from "./event.controller";

import { partnerAuthMiddleware } from "../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../middleware/partnerRole.middleware";
import type { PartnerRequest } from "../../../types/partnerAuth.types";
import { cancelReactivationController, completeReactivationController, createReactivationController, getAllReactivationsController, getReactivationByIdController, pauseReactivationController, publishReactivationController, resumeReactivationController, submitReactivationController, updateReactivationController } from "./event.reactivation.controller";
import authMiddleware from "../../../middleware/auth.middleware";

const router = Router();

const organizerRoleAccess = requirePartnerRole("ORGANIZER");
const organizerAccess = [partnerAuthMiddleware, organizerRoleAccess];
const hostRoleAccess = requirePartnerRole("HOST");

router.get(
  [
    "/events/:eventId/checked-in-users",
    "/events/:eventId/reactivations/:reactivationId/checked-in-users",
  ],
  organizerAccess,
  getCheckedInUsersController,
);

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
  partnerAuthMiddleware,
  (req: PartnerRequest, res, next) => {
    const checkRole = req.partner?.role === "HOST" ? hostRoleAccess : organizerRoleAccess;
    return checkRole(req, res, next);
  },
  getEventByIdController
);

router.get(
  "/events/:eventId/share",
  partnerAuthMiddleware,
  (req: PartnerRequest, res, next) => {
    const checkRole = req.partner?.role === "HOST" ? hostRoleAccess : organizerRoleAccess;
    return checkRole(req, res, next);
  },
  shareEventController,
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

router.patch(
  "/events/:eventId/resume",
  organizerAccess,
  resumeEventController,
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
// RESUME REACTIVATED EVENT
// ======================================================

router.patch(
  "/events/:eventId/reactivate/:reactivationId/resume",
  organizerAccess,
  resumeReactivationController,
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
