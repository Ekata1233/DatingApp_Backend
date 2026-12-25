import { Router, type RequestHandler } from "express";

import {
  getGuestMessagesController,
  sendGuestMessageController,
} from "./guest-messages.controller";

import { partnerAuthMiddleware } from "../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../middleware/partnerRole.middleware";
import type { PartnerRequest } from "../../../types/partnerAuth.types";

const router = Router();

const organizerRoleAccess = requirePartnerRole("ORGANIZER");
const hostRoleAccess = requirePartnerRole("HOST");

const checkRole: RequestHandler = (req: PartnerRequest, res, next) => {
  const access = req.partner?.role === "HOST" ? hostRoleAccess : organizerRoleAccess;
  return access(req, res, next);
};

const partnerAccess = [partnerAuthMiddleware, checkRole];

router.get(
  "/events/:eventId/guest-messages",
  partnerAccess,
  getGuestMessagesController,
);

router.post(
  "/events/:eventId/guest-messages",
  partnerAccess,
  sendGuestMessageController,
);

export default router;
