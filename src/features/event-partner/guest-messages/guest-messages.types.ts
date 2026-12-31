import type { z } from "zod";
import type {
  guestMessageQuerySchema,
  sendGuestMessageSchema,
} from "./guest-messages.validation";

export type GuestMessageQuery = z.infer<typeof guestMessageQuerySchema>;
export type SendGuestMessageInput = z.infer<typeof sendGuestMessageSchema>;

export class GuestMessageServiceError extends Error {
  constructor(message: string, public statusCode = 400) {
    super(message);
    this.name = "GuestMessageServiceError";
  }
}
