import { Router } from "express";

import {
  getCancellationPreviewController,
  cancelEventBookingController,
  getEventRefundStatusController,
} from "./eventCancellation.controller";
import authMiddleware from "../../../../middleware/auth.middleware";

// Use your existing user authentication middleware


const router = Router();

// ======================================================
// GET CANCELLATION PREVIEW
// ======================================================

router.get(
  "/bookings/:bookingId/cancellation-preview",
  authMiddleware,
  getCancellationPreviewController,
);

// ======================================================
// CANCEL EVENT BOOKING
// ======================================================

router.post(
  "/bookings/:bookingId/cancel",
  authMiddleware,
  cancelEventBookingController,
);

// ======================================================
// GET REFUND STATUS
// ======================================================

router.get(
  "/bookings/:bookingId/refund-status",
  authMiddleware,
  getEventRefundStatusController,
);

export default router;