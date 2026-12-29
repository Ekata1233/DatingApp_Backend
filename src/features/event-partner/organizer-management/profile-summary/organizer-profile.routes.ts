import { Router } from "express";
import { optionalAuthMiddleware } from "../../../../middleware/optional.middleware";

import {
  getPublicOrganizerProfileController,
} from "./organizer-profile.controller";

const router = Router();

router.get(
  "/organizer/:businessId/profile",
  optionalAuthMiddleware,
  getPublicOrganizerProfileController,
);

export default router;
