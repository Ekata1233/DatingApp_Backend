import { Router } from "express";

import {
  getPublicOrganizerProfileController,
} from "./organizer-profile.controller";

const router = Router();

// PUBLIC API - NO BEARER TOKEN REQUIRED

router.get(
  "/organizer/:businessId/profile",
  getPublicOrganizerProfileController,
);

export default router;