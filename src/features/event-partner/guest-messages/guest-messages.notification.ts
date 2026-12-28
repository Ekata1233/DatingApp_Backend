import { createNotification } from "../../notification/notification.service";
import { randomUUID } from "node:crypto";
import { prisma } from "../../../prisma/prismaClient";

function failureMessage(error: { code?: string; message?: string } | null) {
  const code = error?.code;
  if (code === "messaging/registration-token-not-registered" ||
      code === "messaging/invalid-registration-token") {
    return "A guest's device is no longer registered for push notifications.";
  }
  if (typeof code === "string" && code.startsWith("messaging/")) {
    return "The push notification service could not process the request.";
  }
  if (error?.message === "Socket.IO has not been initialized") {
    return "The real-time notification service is unavailable.";
  }
  if (typeof code === "string" && /^P\d{4}$/.test(code)) {
    return "A database error interrupted notification processing.";
  }
  return "An unexpected error interrupted notification processing.";
}

export async function notifyGuests(
  recipients: { id: string; full_name: string | null }[],
  event: { id: string; title: string | null },
  message: string,
  eventDateId?: string,
) {
  console.info("[Guest notification] Start", { eventId: event.id, eventDateId, guestCount: recipients.length });
  type Guest = { id: string; name: string | null };
  const processedUsers: Guest[] = [];
  const failedUsers: (Guest & { reason: string })[] = [];
  const reasons = new Set<string>();
  const data = {
    type: "EVENT_PUBLISHED", subtype: "GUEST_MESSAGE", eventId: event.id,
    ...(eventDateId && { eventDateId }),
    guestMessageId: randomUUID(),
  };
  const batchSize = 10;
  for (let i = 0; i < recipients.length; i += batchSize) {
    const batch = recipients.slice(i, i + batchSize);
    const tracking: { notificationId?: string; pushStatus?: "ACCEPTED" | "SKIPPED" }[] = batch.map(() => ({}));
    const results = await Promise.allSettled(batch.map(({ id }, index) =>
      createNotification({
        senderId: null, receiverId: id,
        // The shared service permits only this event type for non-user senders.
        type: "EVENT_PUBLISHED",
        title: event.title ? `Update from ${event.title}` : "Event update",
        message,
        data,
        guestTracking: tracking[index],
      }),
    ));
    await Promise.all(results.map(async (result, index) => {
      const { id, full_name: name } = batch[index];
      const { notificationId, pushStatus } = tracking[index];
      let reason: string | undefined;
      if (result.status === "rejected") {
        reason = failureMessage(result.reason);
        failedUsers.push({ id, name, reason });
        reasons.add(reason);
        console.error("[Guest notification] Processing failed", {
          eventId: event.id, userId: id,
          code: result.reason?.code ?? result.reason?.name ?? "unknown",
        });
      } else {
        processedUsers.push({ id, name });
      }
      if (!notificationId) return;
      try {
        await prisma.notification.update({
          where: { id: notificationId },
          data: { data: { ...data, guestStatus: reason ? "FAILED" : "PROCESSED",
            ...(reason ? { reason } : { pushStatus: pushStatus ?? "UNKNOWN" }) } },
          select: { id: true },
        });
      } catch {
        console.error("[Guest notification] Could not save outcome", { notificationId });
      }
    }));
  }
  const guestCount = recipients.length;
  const processed = processedUsers.length;
  const failed = failedUsers.length;
  const summary = failed
    ? `Processed ${processed} of ${guestCount} guest notifications. ${failed} failed. ${[...reasons].join(" ")}`
    : guestCount
      ? `Message processed for ${guestCount} ${guestCount === 1 ? "guest" : "guests"}.`
      : "No eligible guests were found for this event.";
  return { guestCount, processed, failed, processedUsers, failedUsers, summary };
}
