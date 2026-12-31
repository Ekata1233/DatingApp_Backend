import type { AuthenticatedPartner } from "../../../types/partnerAuth.types";
import {
  GuestMessageServiceError,
  GuestMessageQuery,
  SendGuestMessageInput,
} from "./guest-messages.types";
import { findGuestMessageEvent, findGuestNotifications, findRecipients } from "./guest-messages.repository";
import { notifyGuests } from "./guest-messages.notification";
import { templates } from "./guest-messages.validation";

const getGuestAudience = async (
  partner: AuthenticatedPartner | undefined,
  query: GuestMessageQuery,
) => {
  if (!partner?.businessId || (partner.role === "HOST" && !partner.hostId)) {
    throw new GuestMessageServiceError("Partner access required", 403);
  }

  const event = await findGuestMessageEvent(
    query,
    partner.businessId,
    partner.role === "HOST" ? partner.hostId : undefined,
  );

  if (!event) {
    throw new GuestMessageServiceError("Event or date unavailable", 404);
  }

  const recipients = await findRecipients(event.id, query.eventDateId);
  return { event, recipients };
};

export const getGuestMessagesService = async (
  partner: AuthenticatedPartner | undefined,
  query: GuestMessageQuery,
) => {
  const { event, recipients } = await getGuestAudience(partner, query);
  const rows = await findGuestNotifications(event.id, query.eventDateId);
  type Recipient = { id: string; name: string | null; notificationId: string };
  type Message = {
    messageId: string; title: string; message: string; createdAt: Date;
    eventDateId: string | null;
    processedUsers: (Recipient & { pushStatus?: string })[];
    failedUsers: (Recipient & { reason: string })[];
  };
  const history = new Map<string, Message>();
  for (const row of rows) {
    const data = row.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) continue;
    if (data.guestStatus !== "FAILED" && data.guestStatus !== "PROCESSED") continue;
    const messageId = typeof data.guestMessageId === "string" ? data.guestMessageId : row.id;
    let entry = history.get(messageId);
    if (!entry) {
      entry = {
        messageId, title: row.title, message: row.message, createdAt: row.created_at,
        eventDateId: typeof data.eventDateId === "string" ? data.eventDateId : null,
        processedUsers: [], failedUsers: [],
      };
      history.set(messageId, entry);
    }
    const user = { id: row.receiver.id, name: row.receiver.full_name, notificationId: row.id };
    if (data.guestStatus === "FAILED") {
      entry.failedUsers.push({ ...user, reason: typeof data.reason === "string" ? data.reason : "Processing failed." });
    } else {
      const { pushStatus } = data;
      entry.processedUsers.push(
        pushStatus === "ACCEPTED" || pushStatus === "SKIPPED" ? { ...user, pushStatus } : user,
      );
    }
  }
  const notifications = Array.from(history.values(), entry => ({
    ...entry,
    processed: entry.processedUsers.length,
    failed: entry.failedUsers.length,
  }));
  return { guestCount: recipients.length, templates, notifications };
};

export const sendGuestMessageService = async (
  partner: AuthenticatedPartner | undefined,
  query: GuestMessageQuery,
  input: SendGuestMessageInput,
) => {
  const message = input.message ?? (input.template && templates[input.template]);
  if (!message) {
    throw new GuestMessageServiceError("Choose a template or enter a message (1–500 characters)");
  }

  const { event, recipients } = await getGuestAudience(partner, query);
  return notifyGuests(recipients, event, message, query.eventDateId);
};
