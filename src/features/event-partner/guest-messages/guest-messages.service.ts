import type { AuthenticatedPartner } from "../../../types/partnerAuth.types";
import {
  GuestMessageServiceError,
  GuestMessageQuery,
  SendGuestMessageInput,
} from "./guest-messages.types";
import { findGuestMessageEvent, findRecipients } from "./guest-messages.repository";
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
  const { recipients } = await getGuestAudience(partner, query);
  return { guestCount: recipients.length, templates };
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
