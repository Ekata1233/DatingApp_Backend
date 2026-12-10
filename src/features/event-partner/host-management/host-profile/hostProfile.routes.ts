import { Router } from "express";


import {
  getHostProfileController,
  updateHostProfileController,
} from "./hostProfile.controller";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";

const router = Router();

// ==========================================
// GET HOST PROFILE
// ==========================================

router.get(
  "/profile-get",
  partnerAuthMiddleware,
  getHostProfileController,
);

// ==========================================
// UPDATE HOST PROFILE
// ==========================================

router.patch(
  "/profile-update",
  partnerAuthMiddleware,
  updateHostProfileController,
);

export default router;