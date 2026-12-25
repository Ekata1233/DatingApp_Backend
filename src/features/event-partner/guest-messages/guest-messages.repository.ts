import type { Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import type { GuestMessageQuery } from "./guest-messages.types";

export const findGuestMessageEvent = (
  { eventId, eventDateId }: GuestMessageQuery,
  businessId: string,
  hostId?: string,
) => {
  const hostAccess = { id: hostId, canMessageGuests: true };

  return prisma.event.findFirst({
    where: {
      id: eventId,
      businessDetailsId: businessId,
      isDeleted: false,
      deletedAt: null,
      status: { not: "CANCELLED" },
      dates: eventDateId
        ? { some: { id: eventDateId, status: { not: "CANCELLED" } } }
        : undefined,
      ...(hostId && {
        OR: [
          { host: hostAccess },
          { hosts: { some: { host: hostAccess, status: "ACTIVE", removedAt: null } } },
        ],
      }),
    },
    select: { id: true, title: true },
  });
};

export const findRecipients = (eventId: string, eventDateId?: string) => {
  const booking: Prisma.EventBookingWhereInput = {
    eventId, eventDateId,
    eventDate: { eventId, status: { not: "CANCELLED" } },
    status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED", "ATTENDED", "COMPLETED"] },
  };
  const ticket: Prisma.EventBookingTicketWhereInput = {
    status: { in: ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "ATTENDED"] },
  };
  // Query accounts directly so a buyer with several tickets receives one update.
  return prisma.user.findMany({
    where: {
      account_status: "ACTIVE", deleted_at: null,
      OR: [
        { EventBooking: { some: { ...booking, tickets: { some: ticket } } } },
        { eventBookingGuests: { some: { isNoShow: false, bookingTicket: { ...ticket, booking } } } },
      ],
    },
    select: { id: true },
  });
};
