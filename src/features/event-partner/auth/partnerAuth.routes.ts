import { Router } from "express";

import {
  refreshToken,
  sendOtp,
  verifyOtp,
  selectRole,
  logout,
  savePartnerDeviceToken,
} from "./partnerAuth.controller";

import {
  partnerAuthMiddleware,
} from "../../../middleware/partnerAuth.middleware";

const router = Router();

// ======================================================
// PUBLIC ROUTES
// ======================================================

router.post("/auth/refresh-token", refreshToken);

router.post(
  "/auth/send-otp",
  sendOtp,
);

router.post(
  "/auth/verify-otp",
  verifyOtp,
);

// ======================================================
// PROTECTED ROUTES
// ======================================================

router.post(
  "/auth/select-role",
  partnerAuthMiddleware,
  selectRole,
);

router.post(
  "/auth/device-token",
  partnerAuthMiddleware,
  savePartnerDeviceToken,
);

router.post(
  "/auth/logout",
  partnerAuthMiddleware,
  logout,
);

export default router;
