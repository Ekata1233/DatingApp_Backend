import { Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import {
  calculateEventPayout,
  getPayoutRates,
  payoutBookingSelect,
  payoutBookingWhere,
} from "../../events/payout/eventPayout.service";
import { EventPayoutServiceError } from "../../events/payout/eventPayout.types";

import { payoutStatuses, type OrganizerPayoutQuery, type PayoutStatus, type PayoutTimelineStep } from "./payout.types";

const sectionTitles = {
  scheduled: "Payout coming",
  settling: "Settling",
  upcoming: "Upcoming events",
  paid: "Paid",
  cancelled: "Cancelled",
};

const payoutEventSelect = {
  title: true,
  status: true,
  totalCapacity: true,
  menCapacity: true,
  womenCapacity: true,
  otherCapacity: true,
  menDiscountedPrice: true,
  womenDiscountedPrice: true,
  otherDiscountedPrice: true,
  photos: {
    where: { photoType: "EVENT" },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    take: 1,
    select: { photoUrl: true },
  },
} satisfies Prisma.EventSelect;

export async function getOrganizerPayouts(
  partnerId: string,
  businessId: string,
  query: OrganizerPayoutQuery,
) {
  const business = await prisma.businessDetails.findFirst({
    where: { id: businessId, partnerId },
    select: { id: true },
  });
  if (!business) {
    throw new EventPayoutServiceError(403, "Access denied to this business");
  }

  const now = new Date();
  const dates = await prisma.eventDate.findMany({
    where: {
      event: {
        businessDetailsId: businessId,
        isDeleted: false,
        deletedAt: null,
      },
      OR: [
        { event: { status: { in: ["PUBLISHED", "PAUSED", "COMPLETED", "EXPIRED", "CANCELLED"] } } },
        { bookings: { some: payoutBookingWhere } },
      ],
    },
    orderBy: [{ startDateTime: "asc" }, { id: "asc" }],
    select: {
      id: true,
      eventId: true,
      startDateTime: true,
      endDateTime: true,
      timezone: true,
      status: true,
      totalGuestCapacity: true,
      event: { select: payoutEventSelect },
    },
  });

  const counts = { all: dates.length, scheduled: 0, settling: 0, upcoming: 0, paid: 0, cancelled: 0 };
  const classified = dates.map((date) => {
    const status = getPayoutStatus(date, now);
    counts[status]++;
    return { date, status };
  });

  const sections = query.status === "all" ? payoutStatuses : [query.status];
  const matching = sections.flatMap((status) => {
    const entries = classified.filter((entry) => entry.status === status);
    return status === "upcoming" ? entries : entries.reverse();
  });
  const offset = (query.page - 1) * query.limit;
  const page = matching.slice(offset, offset + query.limit);
  const [rates, financials] = page.length
    ? await Promise.all([getPayoutRates(), loadCardFinancials(page.map(({ date }) => date.id))])
    : [null, []];
  const financialsByDate = new Map(financials.map((row) => [row.id, row] as const));

  const cards = page.map(({ date, status }) => {
    const bookings = financialsByDate.get(date.id)?.bookings ?? [];
    if (bookings.length && !rates) {
      throw new EventPayoutServiceError(503, "Global amount configuration not found");
    }
    const amounts = rates ? calculateEventPayout(bookings, rates) : null;
    const isEventToday = status === "upcoming" &&
      (date.startDateTime <= now || isSameCalendarDay(date.startDateTime, now, date.timezone));

    return {
      eventId: date.eventId,
      eventDateId: date.id,
      title: date.event.title,
      imageUrl: date.event.photos[0]?.photoUrl ?? null,
      startDateTime: date.startDateTime,
      endDateTime: date.endDateTime,
      timezone: date.timezone,
      status,
      isEventToday,
      scheduledPayoutAt: null,
      paidAt: null,
      tickets: {
        sold: amounts?.summary.ticketSales.ticketCount ?? 0,
        ...getTicketConfiguration(date.event, date.totalGuestCapacity),
      },
      grossTicketSales: amounts?.grossTicketSales ?? 0,
      guestRefunds: { count: amounts?.refundCount ?? 0, amount: amounts?.refundAmount ?? 0 },
      welvorsFeeAndTax: amounts?.deductions ?? 0,
      estimatedPayout: status === "cancelled" ? null : amounts?.summary.youReceive.amount ?? 0,
    };
  });

  return {
    currency: "INR",
    counts,
    sections: sections.map((status) => ({
      status,
      title: sectionTitles[status],
      count: counts[status],
      items: cards.filter((card) => card.status === status),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: matching.length,
      hasMore: offset + query.limit < matching.length,
    },
  };
}

const complaintWindowDays = 3;
const dayMs = 86_400_000;

export async function getOrganizerPayoutDetails(partnerId: string, businessId: string, eventDateId: string) {
  const date = await prisma.eventDate.findFirst({
    where: {
      id: eventDateId,
      event: {
        businessDetailsId: businessId,
        businessDetails: { partnerId },
        isDeleted: false,
        deletedAt: null,
      },
      OR: [
        { event: { status: { in: ["PUBLISHED", "PAUSED", "COMPLETED", "EXPIRED", "CANCELLED"] } } },
        { bookings: { some: payoutBookingWhere } },
      ],
    },
    select: {
      id: true,
      eventId: true,
      startDateTime: true,
      endDateTime: true,
      timezone: true,
      status: true,
      bookingOpensAt: true,
      bookingClosesAt: true,
      isBookingEnabled: true,
      totalGuestCapacity: true,
      event: {
        select: { ...payoutEventSelect, cancellationPolicy: true, refundPolicy: true, priceType: true },
      },
      bookings: {
        where: payoutBookingWhere,
        select: {
          cancelledAt: true,
          refundStatus: true,
          tickets: {
            select: {
              ...payoutBookingSelect.tickets.select,
              id: true,
              cancelledAt: true,
              checkedInAt: true,
              guestCount: true,
              guests: {
                orderBy: [{ isPrimaryGuest: "desc" }, { id: "asc" }],
                take: 1,
                select: { fullName: true },
              },
            },
          },
        },
      },
    },
  });
  if (!date) {
    throw new EventPayoutServiceError(404, "Event payout not found");
  }

  const [rates, bank] = await Promise.all([
    getPayoutRates(),
    prisma.bankDetails.findFirst({
      where: { businessId, isActive: true },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { payoutCycle: true },
    }),
  ]);
  if (!rates) {
    throw new EventPayoutServiceError(503, "Global amount configuration not found");
  }

  const now = new Date();
  const status = getPayoutStatus(date, now);
  const config = getTicketConfiguration(date.event, date.totalGuestCapacity);
  const amounts = calculateEventPayout(date.bookings, rates);
  const { summary } = amounts;
  const allTickets = date.bookings.flatMap((booking) => booking.tickets);
  const booked = summary.ticketSales.ticketCount;
  const occupiedSeats = allTickets
    .filter((ticket) => !["CANCELLED", "EXPIRED", "PENDING"].includes(ticket.status))
    .reduce((total, ticket) => total + ticket.guestCount, 0);
  const guestCapacity = config.guestCapacity;
  const seatsLeft = guestCapacity === null ? null : Math.max(0, guestCapacity - occupiedSeats);
  const receivedAmount = status === "cancelled" ? null : summary.youReceive.amount;
  const cancellations = date.bookings.flatMap((booking) => booking.tickets
    .filter((ticket) => ticket.status === "CANCELLED")
    .map((ticket) => {
      const cancelledAt = ticket.cancelledAt ?? booking.cancelledAt;
      return {
        ticketId: ticket.id,
        guestName: ticket.guests[0]?.fullName ?? null,
        cancelledAt,
        daysBeforeEvent: cancelledAt && cancelledAt <= date.startDateTime
          ? Math.floor((date.startDateTime.getTime() - cancelledAt.getTime()) / dayMs)
          : null,
        ticketAmount: Number(ticket.ticketAmount),
        refundedAmount: Number(ticket.refundedAmount),
        refundPercentage: ticket.ticketAmount.gt(0)
          ? Number(ticket.refundedAmount.mul(100).div(ticket.ticketAmount).toDecimalPlaces(2))
          : null,
        refundStatus: booking.refundStatus,
      };
    }))
    .sort((a, b) => (b.cancelledAt?.getTime() ?? 0) - (a.cancelledAt?.getTime() ?? 0) ||
      a.ticketId.localeCompare(b.ticketId));

  const bookingClosesAt = date.bookingClosesAt ?? date.startDateTime;
  const complaintWindowEndsAt = new Date((date.endDateTime ?? date.startDateTime).getTime() + complaintWindowDays * dayMs);
  const timeline: PayoutTimelineStep[] = [
    { key: "ticket_sales", label: "Tickets on sale", at: bookingClosesAt,
      status: now >= bookingClosesAt ? "done" : date.bookingOpensAt && now < date.bookingOpensAt ? "next" : "current" },
    { key: "event_day", label: "Event day", at: date.startDateTime,
      status: status === "settling" ? "done" : now >= date.startDateTime ? "current" : "next" },
    { key: "complaint_window", label: "Complaint window ends", at: complaintWindowEndsAt,
      status: now >= complaintWindowEndsAt ? "done" : status === "settling" ? "current" : "next" },
    { key: "bank_payout", label: "Paid to your bank", at: null, status: "unavailable" },
  ];

  const projectedPayout = status === "upcoming" && now < bookingClosesAt && date.isBookingEnabled &&
    seatsLeft !== null && seatsLeft > 0 && config.unitPrice !== null && date.event.priceType === "PER_PERSON"
    ? calculateEventPayout([...date.bookings, {
        tickets: [{
          status: "CONFIRMED",
          ticketAmount: new Prisma.Decimal(config.unitPrice).mul(seatsLeft),
          refundedAmount: new Prisma.Decimal(0),
        }],
      }], rates).summary.youReceive.amount
    : null;

  return {
    eventId: date.eventId,
    eventDateId: date.id,
    title: date.event.title,
    imageUrl: date.event.photos[0]?.photoUrl ?? null,
    startDateTime: date.startDateTime,
    endDateTime: date.endDateTime,
    timezone: date.timezone,
    status,
    isEventToday: status === "upcoming" &&
      (date.startDateTime <= now || isSameCalendarDay(date.startDateTime, now, date.timezone)),
    currency: summary.currency,
    payout: {
      amount: receivedAmount,
      isEstimated: receivedAmount !== null,
      scheduledPayoutAt: null,
      paidAt: null,
      cycle: bank?.payoutCycle ?? null,
    },
    timeline: status === "cancelled" ? [] : timeline,
    complaintWindowDays,
    tickets: {
      ...config,
      booked,
      attended: allTickets.filter((ticket) => ticket.status !== "CANCELLED" &&
        ticket.status !== "NO_SHOW" && (ticket.checkedInAt ||
        ["CHECKED_IN", "CHECKED_OUT", "ATTENDED"].includes(ticket.status))).length,
      noShows: allTickets.filter((ticket) => ticket.status === "NO_SHOW").length,
      seatsLeft: status === "upcoming" ? seatsLeft : null,
      occupancyPercentage: guestCapacity && guestCapacity > 0
        ? Math.round(occupiedSeats / guestCapacity * 100)
        : null,
      guestCancellations: cancellations.length,
      earningsPerTicket: booked && receivedAmount !== null
        ? Number(new Prisma.Decimal(receivedAmount).div(booked).toDecimalPlaces(2))
        : null,
    },
    breakdown: {
      ticketSales: { count: allTickets.length, amount: amounts.grossTicketSales },
      guestRefunds: { count: amounts.refundCount, amount: amounts.refundAmount },
      tds: { ...summary.tds, label: "TDS · Sec 194-O" },
      gstTCS: { ...summary.gstTCS, label: "GST TCS · Sec 52" },
      welvorsCommission: summary.welvorsCommission,
      gstOnCommission: summary.gstOnCommission,
      ticketGST: summary.ticketGST,
      youReceive: receivedAmount,
    },
    cancellations,
    refundPolicy: { type: date.event.cancellationPolicy, description: date.event.refundPolicy },
    projectedPayout,
  };
}

function getPayoutStatus(date: {
  startDateTime: Date;
  endDateTime: Date | null;
  status: string;
  event: { status: string };
}, now: Date): PayoutStatus {
  if (date.status === "CANCELLED" || date.event.status === "CANCELLED") return "cancelled";
  if (date.status === "SCHEDULED" && (date.endDateTime ?? date.startDateTime) >= now) return "upcoming";
  return "settling";
}

function getTicketConfiguration(
  event: Prisma.EventGetPayload<{ select: typeof payoutEventSelect }>,
  totalGuestCapacity: number | null,
) {
  const capacityByCategory = {
    men: event.menCapacity,
    women: event.womenCapacity,
    other: event.otherCapacity,
  };
  const categoryCapacities = Object.values(capacityByCategory).filter((value) => value !== null);
  const capacity = event.totalCapacity ?? (categoryCapacities.length
    ? categoryCapacities.reduce((total, value) => total + value, 0)
    : null);
  const unitPriceByCategory = {
    men: event.menDiscountedPrice === null ? null : Number(event.menDiscountedPrice),
    women: event.womenDiscountedPrice === null ? null : Number(event.womenDiscountedPrice),
    other: event.otherDiscountedPrice === null ? null : Number(event.otherDiscountedPrice),
  };
  const unitPrices = [...new Set(Object.values(unitPriceByCategory).filter((value) => value !== null))];
  return {
    capacity,
    capacityByCategory,
    guestCapacity: totalGuestCapacity ?? capacity,
    unitPrice: unitPrices.length === 1 ? unitPrices[0] : null,
    unitPriceByCategory,
    unitPrices,
  };
}

function isSameCalendarDay(start: Date, now: Date, timeZone: string) {
  let calendar: Intl.DateTimeFormat;
  try {
    calendar = new Intl.DateTimeFormat("en-IN", { timeZone });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    calendar = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata" });
  }
  return calendar.format(start) === calendar.format(now);
}

function loadCardFinancials(ids: string[]) {
  return prisma.eventDate.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      bookings: { where: payoutBookingWhere, select: payoutBookingSelect },
    },
  });
}
