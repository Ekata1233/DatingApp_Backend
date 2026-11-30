import { Router } from "express";

import authMiddleware from "../../middleware/auth.middleware";

import {
  cancelEventBookingController,
  getEventBookingPaymentSuccessController,
  getUserEventBookingsController,
} from "./event.controller";

const router = Router();

// ============================================
// PAYMENT SUCCESS
// ============================================

router.get(
  "/event-bookings/:bookingId/payment-success",
  authMiddleware,
  getEventBookingPaymentSuccessController,
);

// ============================================
// MY TICKETS
// ============================================

//----------------NOT WORKING THIS API ----------------
//----------------CHECK THIS API IN USER FOLDER-------------------
router.get(
  "/event/my-ticket",
  authMiddleware,
  getUserEventBookingsController,
);

// ============================================
// CANCEL BOOKING
// ============================================

router.post(
  "/event-bookings/:bookingId/cancel",
  authMiddleware,
  cancelEventBookingController,
);

export default router;