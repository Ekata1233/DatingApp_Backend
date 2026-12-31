import type { Prisma } from "@prisma/client";
import { guestSummary } from "../../../event/bookingGuest";
import { hasCompletedPayment } from "../../../event/event.service";
import { prisma } from "../../../../prisma/prismaClient";
import type { MyTicketTab, MyTicketsQuery } from "./my-tickets.types";

const eventSelect = {
  id: true,
  title: true,
  eventDurationType: true,
  businessDetails: {
    select: {
      id: true,
      brandName: true,
      logoUrl: true,
      partner: { select: { id: true, fullName: true, profilePhoto: true } },
    },
  },
  host: { select: { id: true, fullName: true, photoUrl: true } },
  category: { select: { id: true, label: true, value: true, icon: true } },
  photos: {
    where: { photoType: "EVENT" },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    take: 1,
    select: { photoUrl: true },
  },
  venue: { select: { venueName: true, fullAddress: true } },
  tripDetails: { select: { pickupPoint: true, exactPickupSpot: true, pickupCity: true } },
} satisfies Prisma.EventSelect;

const dateSelect = {
  id: true, eventId: true, startDateTime: true, endDateTime: true, timezone: true, status: true,
} satisfies Prisma.EventDateSelect;

const bookingSelect = {
  id: true,
  userId: true,
  status: true,
  paymentStatus: true,
  refundStatus: true,
  refundAmount: true,
  refundMethod: true,
  ticketCount: true,
  ticketAmount: true,
  totalAmount: true,
  paidAmount: true,
  event: { select: eventSelect },
  eventDate: { select: dateSelect },
  payment: { select: { status: true, purpose: true, userId: true, referenceId: true, currency: true, amount: true } },
  tickets: { select: {
    status: true, checkedInAt: true, refundedAmount: true, qrCodeUrl: true,
    ticketId: true, ticketType: true,
    guests: { select: {
      ...guestSummary, email: true, phoneNumber: true,
      emergencyContactName: true, emergencyContactPhone: true,
    } },
  } },
} satisfies Prisma.EventBookingSelect;

export async function getMyTickets(userId: string, query: MyTicketsQuery) {
  const now = new Date();
  const category: Prisma.EventWhereInput = query.category.toLowerCase() === "all"
    ? {}
    : { category: { value: { equals: query.category, mode: "insensitive" } } };
  const base: Prisma.EventBookingWhereInput = { userId, event: category };
  const cancelled: Prisma.EventBookingWhereInput = {
    OR: [
      { status: { in: ["CANCELLED", "REFUND_PENDING", "REFUNDED"] }, paymentStatus: "PAID" },
      {
        status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED", "COMPLETED", "ATTENDED"] },
        paymentStatus: "PAID",
        OR: [{ eventDate: { status: "CANCELLED" } }, { event: { status: "CANCELLED" } }],
      },
    ],
  };
  const upcoming: Prisma.EventBookingWhereInput = {
    status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED"] },
    eventDate: {
      status: "SCHEDULED",
      OR: [{ endDateTime: { gt: now } }, { endDateTime: null, startDateTime: { gt: now } }],
    },
  };
  const active: Prisma.EventBookingWhereInput = {
    ...base,
    paymentStatus: "PAID",
    AND: [{ NOT: cancelled }],
  };
  const bookingFilters = {
    upcoming: { AND: [active, upcoming] },
    past: {
      AND: [active, { NOT: upcoming }, { status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED", "COMPLETED", "ATTENDED", "EXPIRED"] } }],
    },
    cancelled: { AND: [base, cancelled] },
  } satisfies Record<Exclude<MyTicketTab, "waitlist">, Prisma.EventBookingWhereInput>;
  const waitlist: Prisma.EventWaitlistWhereInput = {
    userId,
    eventDate: {
      status: "SCHEDULED",
      startDateTime: { gt: now },
      event: { ...category, status: "PUBLISHED", isDeleted: false, deletedAt: null },
    },
    OR: [{ status: "WAITING" }, { status: "OFFERED", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
  };

  const paging = { skip: (query.page - 1) * query.limit, take: query.limit };
  const tab = query.tab;
  const [upcomingCount, pastCount, waitlistCount, cancelledCount, items] = await Promise.all([
    prisma.eventBooking.count({ where: bookingFilters.upcoming }),
    prisma.eventBooking.count({ where: bookingFilters.past }),
    prisma.eventWaitlist.count({ where: waitlist }),
    prisma.eventBooking.count({ where: bookingFilters.cancelled }),
    tab === "waitlist"
      ? prisma.eventWaitlist.findMany({
          where: waitlist,
          ...paging,
          orderBy: [{ eventDate: { startDateTime: "asc" } }, { id: "asc" }],
          select: {
            id: true, status: true, quantity: true, ticketType: true, expiresAt: true,
            eventDate: { select: { ...dateSelect, event: { select: eventSelect } } },
          },
        }).then((rows) => rows.map((row) => ({
          ...eventCard(row.eventDate.event, row.eventDate),
          waitlistId: row.id,
          status: row.status,
          ticketCount: row.quantity,
          ticketType: row.ticketType,
          offerExpiresAt: row.expiresAt,
          actions: { entryQr: null, cancel: null },
        })))
      : prisma.eventBooking.findMany({
          where: bookingFilters[tab],
          ...paging,
          orderBy: [{ eventDate: { startDateTime: tab === "upcoming" ? "asc" : "desc" } }, { id: "asc" }],
          select: tab === "past"
            ? {
                ...bookingSelect,
                eventDate: {
                  select: {
                    ...dateSelect,
                    reviews: { where: { userId }, select: { rating: true } },
                  },
                },
              }
            : bookingSelect,
        }).then((rows) => rows.map((row) => ({
          ...bookingCard(row, tab, now),
          ...("reviews" in row.eventDate ? { rating: row.eventDate.reviews[0]?.rating ?? null } : {}),
        }))),
  ]);
  const counts = { upcoming: upcomingCount, past: pastCount, waitlist: waitlistCount, cancelled: cancelledCount };

  return {
    tab,
    category: query.category,
    counts,
    items,
    pagination: { page: query.page, limit: query.limit, total: counts[tab], hasMore: paging.skip + query.limit < counts[tab] },
  };
}

function eventCard(
  event: Prisma.EventGetPayload<{ select: typeof eventSelect }>,
  date: Prisma.EventDateGetPayload<{ select: typeof dateSelect }>,
) {
  const pickup = event.tripDetails?.pickupPoint || event.tripDetails?.exactPickupSpot || event.tripDetails?.pickupCity;
  return {
    eventId: event.id,
    eventDateId: date.id,
    title: event.title,
    imageUrl: event.photos[0]?.photoUrl ?? null,
    category: event.category,
    eventDurationType: event.eventDurationType,
    eventPartner: event.businessDetails
      ? {
          ...event.businessDetails.partner,
          businessId: event.businessDetails.id,
          brandName: event.businessDetails.brandName,
          logoUrl: event.businessDetails.logoUrl,
        }
      : null,
    host: event.host ?? null,
    startDateTime: date.startDateTime,
    endDateTime: date.endDateTime,
    timezone: date.timezone,
    location: pickup
      ? { type: "pickup", name: pickup, address: event.tripDetails?.exactPickupSpot ?? null }
      : { type: "venue", name: event.venue?.venueName ?? null, address: event.venue?.fullAddress ?? null },
  };
}

function bookingCard(
  row: Prisma.EventBookingGetPayload<{ select: typeof bookingSelect }>,
  tab: Exclude<MyTicketTab, "waitlist">,
  now: Date,
) {
  const canAct = tab === "upcoming" && row.event.id === row.eventDate.eventId && hasCompletedPayment(row);
  const hasQr = row.tickets.some((ticket) => ticket.status === "CONFIRMED" && ticket.qrCodeUrl);
  const canCancel = canAct && row.status === "CONFIRMED" && row.refundStatus === "NOT_REQUESTED" &&
    row.eventDate.startDateTime > now && row.tickets.length === row.ticketCount && row.tickets.length > 0 &&
    row.tickets.every((ticket) => ticket.status === "CONFIRMED" && !ticket.checkedInAt && ticket.refundedAmount.isZero());
  const bookingPath = `/api/user/event-bookings/${row.id}`;
  return {
    ...eventCard(row.event, row.eventDate),
    bookingId: row.id,
    ticketGuests: row.tickets.map(({ ticketId, ticketType, guests }) => ({
      ticketId, ticketType, guests,
    })),
    status: tab === "cancelled" && (row.status === "CONFIRMED" || row.status === "PARTIALLY_CANCELLED" ||
      row.status === "COMPLETED" || row.status === "ATTENDED") ? "EVENT_CANCELLED" : row.status,
    ticketCount: row.ticketCount,
    ticketAmount: Number(row.ticketAmount),
    paidAmount: Number(row.paidAmount),
    refundAmount: row.refundAmount?.toNumber() ?? 0,
    refundMethod: row.refundMethod,
    currency: row.payment?.currency ?? "INR",
    // actions: {
    //   entryQr: canAct && hasQr ? { method: "GET", path: `${bookingPath}/payment-success` } : null,
    //   cancel: canCancel ? { method: "POST", path: `${bookingPath}/cancel` } : null,
    // },
  };
}
