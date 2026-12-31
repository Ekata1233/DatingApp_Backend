import type { Prisma } from "@prisma/client";

// Contact fields are only added by the booking owner's query.
export const guestSummary = {
  id: true, fullName: true, gender: true, age: true,
  isPrimaryGuest: true, checkedInAt: true, checkedOutAt: true, isNoShow: true,
} satisfies Prisma.EventBookingGuestSelect;

export type TicketGuestSummary = {
  ticketId: string;
  ticketType: string;
  guests: Prisma.EventBookingGuestGetPayload<{ select: typeof guestSummary }>[];
};
