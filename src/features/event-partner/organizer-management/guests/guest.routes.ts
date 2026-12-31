import { Router } from "express";
import { guestDownloadAuth, downloadGuestList } from "./guest.download";

import {
  getGuestListController,
} from "./guest.controller";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";

const router = Router();


// ========================================
// GET EVENT GUEST LIST
// ========================================

router.get(
  "/:eventId/guests",
  partnerAuthMiddleware,
  getGuestListController,
);

router.get(
  "/:eventId/guests/download",
  guestDownloadAuth,
  downloadGuestList,
);

export default router;
