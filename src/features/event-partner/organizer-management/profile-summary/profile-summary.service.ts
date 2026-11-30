import { prisma } from "../../../../prisma/prismaClient";
import { getCheckInSummaryService } from "../check-in/check-in.service";
import type { OrganizerProfileSummary } from "./profile-summary.types";

const timezone = "Asia/Kolkata";
const istOffsetMs = 330 * 60 * 1000;
const dayMs = 24 * 60 * 60 * 1000;
const flagship = { requiredEvents: 25, minimumRating: 4.5, commissionPercentage: 18, featuredPlacement: true };

export async function getOrganizerProfileSummary(
  partnerId: string,
  businessId: string,
): Promise<OrganizerProfileSummary | null> {
  const now = new Date();
  const business = await prisma.businessDetails.findFirst({
    where: { id: businessId, partnerId },
    select: {
      id: true,
      brandName: true,
      tradeName: true,
      legalName: true,
      logoUrl: true,
      status: true,
      partner: { select: { fullName: true } },
      verifyId: { select: { city: true, aadhaarStatus: true } },
      agreements: {
        where: {
          status: "SIGNED",
          terminatedAt: null,
          AND: [
            { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          ],
        },
        orderBy: [{ signedAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { commissionPercentage: true },
      },
    },
  });
  if (!business) return null;

  const localNow = new Date(now.getTime() + istOffsetMs);
  const startOfToday = new Date(Math.floor(localNow.getTime() / dayMs) * dayMs - istOffsetMs);
  const endOfToday = new Date(startOfToday.getTime() + dayMs);
  const eventScope = { businessDetailsId: businessId, isDeleted: false, deletedAt: null };
  const [reviews, eventsDone, todayDates, globalAmount] = await Promise.all([
    prisma.businessReview.aggregate({
      where: { businessId, status: "PUBLISHED", isDeleted: false, deletedAt: null },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.event.count({
      where: {
        ...eventScope,
        OR: [{ status: "COMPLETED" }, { dates: { some: { status: "COMPLETED" } } }],
      },
    }),
    prisma.eventDate.findMany({
      where: {
        event: { ...eventScope, status: { in: ["PUBLISHED", "PAUSED", "COMPLETED", "EXPIRED"] } },
        status: { in: ["SCHEDULED", "COMPLETED", "EXPIRED"] },
        startDateTime: { lt: endOfToday },
        OR: [
          { startDateTime: { gte: startOfToday } },
          { endDateTime: { gte: startOfToday } },
        ],
      },
      orderBy: [{ startDateTime: "asc" }, { id: "asc" }],
      select: {
        id: true,
        eventId: true,
        status: true,
        startDateTime: true,
        endDateTime: true,
        gateOpensAt: true,
        timezone: true,
        event: { select: { title: true, venue: { select: { venueName: true } } } },
      },
    }),
    business.agreements.length ? null : prisma.globalAmount.findFirst({
      orderBy: { createdAt: "asc" },
      select: { welvorsCommission: true },
    }),
  ]);

  const today = todayDates.find((date) =>
    date.status === "SCHEDULED" && (date.gateOpensAt ?? date.startDateTime) <= now &&
    (date.endDateTime ?? date.startDateTime) >= now,
  ) ?? todayDates.find((date) => date.status === "SCHEDULED" && date.startDateTime > now)
    ?? todayDates[todayDates.length - 1];
  let todayEvent: OrganizerProfileSummary["todayEvent"] = null;
  if (today) {
    const checkIn = await getCheckInSummaryService({
      businessId,
      eventId: today.eventId,
      eventDateId: today.id,
    });
    todayEvent = {
      eventId: today.eventId,
      eventDateId: today.id,
      status: today.status,
      title: today.event.title,
      venueName: today.event.venue?.venueName ?? null,
      startDateTime: today.startDateTime,
      endDateTime: today.endDateTime,
      gateOpensAt: today.gateOpensAt,
      timezone: today.timezone,
      checkIn: {
        checkedIn: checkIn.checkedIn,
        totalGuests: checkIn.totalGuests,
        enabled: checkIn.checkInEnabled,
        opensAt: checkIn.checkInOpensAt,
      },
    };
  }

  const firstName = business.partner.fullName?.trim().split(/\s+/)[0] || null;
  const hour = localNow.getUTCHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const average = reviews._avg.rating;
  const commission = business.agreements[0]?.commissionPercentage ?? globalAmount?.welvorsCommission;

  return {
    greeting: { text: firstName ? `${greeting}, ${firstName}` : greeting, firstName, timezone },
    organizer: {
      businessId: business.id,
      brandName: business.brandName || business.tradeName || business.legalName,
      legalName: business.legalName,
      city: business.verifyId?.city ?? null,
      logoUrl: business.logoUrl,
      status: business.status,
      isVerified: business.verifyId?.aadhaarStatus === "VERIFIED",
    },
    rating: { average: average === null ? null : Math.round(average * 10) / 10, reviewCount: reviews._count._all },
    eventsDone,
    tier: {
      current: "STANDARD",
      commissionPercentage: commission?.toNumber() ?? null,
      next: {
        name: "FLAGSHIP",
        completedEvents: eventsDone,
        ...flagship,
        eligible: eventsDone >= flagship.requiredEvents && average !== null && average >= flagship.minimumRating,
      },
    },
    todayEvent,
  };
}
