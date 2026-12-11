// ==========================================
// TYPES
// ==========================================

import { Prisma } from "@prisma/client";

export type CheckInContext = {
  businessId: string;
  hostId?: string;
  eventId: string;
  eventDateId: string;
};

export type GetCheckInGuestsInput = CheckInContext & {
  type: "all" | "checked_in" | "pending";
  search?: string;
  page: number;
  limit: number;
};

export type ConfirmCheckInInput = CheckInContext & {
  partnerId: string;
  ticketId: string;
} & (
  | {
      method: "QR";
      qrToken: string;
    }
  | {
      method: "MANUAL";
    }
);

export type CheckInDb = Prisma.TransactionClient;

export type CheckOutInput = CheckInContext & { partnerId: string } & (
  | { method: "QR"; qrToken: string }
  | { method: "MANUAL"; ticketId: string }
);

// ==========================================
// ERROR CLASS
// Reuse if already present
// ==========================================

export class CheckInError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code: string
  ) {
    super(message);
    this.name = "CheckInError";
  }
}
