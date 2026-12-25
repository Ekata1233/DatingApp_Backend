import { createNotification } from "../../notification/notification.service";

export async function notifyGuests(
  recipients: { id: string }[],
  event: { id: string; title: string | null },
  message: string,
  eventDateId?: string,
) {
  console.info("[Guest notification] Start", { eventId: event.id, eventDateId, guestCount: recipients.length });
  let failed = 0;
  const batchSize = 10;
  for (let i = 0; i < recipients.length; i += batchSize) {
    const results = await Promise.allSettled(recipients.slice(i, i + batchSize).map(({ id }) =>
      createNotification({
        senderId: null, receiverId: id,
        // The shared service permits only this event type for non-user senders.
        type: "EVENT_PUBLISHED",
        title: event.title ? `Update from ${event.title}` : "Event update",
        message,
        data: {
          type: "EVENT_PUBLISHED", subtype: "GUEST_MESSAGE", eventId: event.id,
          ...(eventDateId && { eventDateId }),
        },
      }),
    ));
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        failed++;
        console.error("[Guest notification] Processing failed", {
          eventId: event.id, userId: recipients[i + index].id,
          code: result.reason?.code ?? result.reason?.name ?? "unknown",
        });
      }
    });
  }
  return { guestCount: recipients.length, processed: recipients.length - failed, failed };
}
