import { Router } from "express";

import {
  getAllOrganizersController,
  getOrganizerDetailsController,
} from "./organizer.controller";

const router = Router();

// ==========================================
// GET ALL ORGANIZERS
// ==========================================

router.get(
  "/organizers/get-all",
  getAllOrganizersController,
);

// ==========================================
// GET ORGANIZER DETAILS
// ==========================================

router.get(
  "/organizers/:businessId/get",
  getOrganizerDetailsController,
);

// ==========================================
// EXPORT ROUTER
// ==========================================

export default router;