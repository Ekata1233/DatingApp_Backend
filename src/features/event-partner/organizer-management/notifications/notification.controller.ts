import type { Response } from "express";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { listNotifications, readNotification } from "./notification.service";
import { notificationPageSchema, notificationParamsSchema, notificationReadSchema } from "./notification.validation";

export async function listNotificationsController(req: PartnerRequest, res: Response) {
  const partner = req.partner;
  if (!partner?.businessId) return res.status(403).json({ success: false, message: "Organizer business required" });

  const query = notificationPageSchema.safeParse(req.query);
  if (!query.success) return res.status(400).json({ success: false, message: "Invalid pagination" });

  try {
    const data = await listNotifications({ partnerId: partner.id, businessId: partner.businessId }, query.data);
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Failed to list organizer notifications", error);
    return res.status(500).json({ success: false, message: "Failed to list notifications" });
  }
}

export async function readNotificationController(req: PartnerRequest, res: Response) {
  const partner = req.partner;
  if (!partner?.businessId) return res.status(403).json({ success: false, message: "Organizer business required" });

  const params = notificationParamsSchema.safeParse(req.params);
  const body = notificationReadSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    return res.status(400).json({ success: false, message: "Invalid notification IDs" });
  }

  try {
    const data = await readNotification(
      { partnerId: partner.id, businessId: partner.businessId }, params.data.notificationId, body.data.notificationIds ?? [],
    );
    if (!data) return res.status(404).json({ success: false, message: "Notification not found" });
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Failed to mark organizer notification as read", error);
    return res.status(500).json({ success: false, message: "Failed to mark notification as read" });
  }
}
