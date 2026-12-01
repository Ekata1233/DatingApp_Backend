import { Router } from "express";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { listNotificationsController, readNotificationController } from "./notification.controller";

const router = Router();

router.get("/notifications", partnerAuthMiddleware, requirePartnerRole("ORGANIZER"), listNotificationsController);
router.patch("/notifications/:notificationId/read", partnerAuthMiddleware, requirePartnerRole("ORGANIZER"), readNotificationController);

export default router;
