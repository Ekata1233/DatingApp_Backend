import type { OrganizerNotification, Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import type { NotificationPage, NotificationScope } from "./notification.types";

type FeedRow = Pick<OrganizerNotification, "id" | "type" | "title" | "body" | "data" | "readAt" | "createdAt"> & {
  notificationIds: string[];
};

export async function listNotifications(scope: NotificationScope, { page, limit }: NotificationPage) {
  const recentSince = new Date(Date.now() - 24 * 60 * 60 * 1000);
  type ResultRow = { unreadmsgcount: number } & (FeedRow | { id: null });
  const result = await prisma.$queryRaw<ResultRow[]>`
    WITH scoped AS (
      SELECT *, CASE
        WHEN "type" = 'BOOKING_CONFIRMED' AND "readAt" IS NULL AND "createdAt" >= ${recentSince}
        THEN COALESCE('booking:' || ("data"->>'eventDateId'), "id"::text)
        ELSE "id"::text
      END AS group_key
      FROM "organizer_notifications"
      WHERE "partnerId" = ${scope.partnerId}::uuid AND "businessId" = ${scope.businessId}::uuid
    ),
    grouped AS (
      SELECT array_agg("id"::text ORDER BY "createdAt" DESC, "id" DESC) AS ids
      FROM scoped
      GROUP BY group_key
    ),
    feed AS (
      SELECT n."id", n."type"::text AS "type", n."title", n."body", n."data", n."readAt", n."createdAt", g.ids AS "notificationIds"
      FROM grouped g
      JOIN scoped n ON n."id" = g.ids[1]::uuid
    )
    SELECT totals.unreadmsgcount, p.*
    FROM (SELECT COUNT(*)::int AS unreadmsgcount FROM feed WHERE "readAt" IS NULL) totals
    LEFT JOIN (
      SELECT * FROM feed
      ORDER BY "createdAt" DESC, "id" DESC
      LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}
    ) p ON TRUE
    ORDER BY p."createdAt" DESC, p."id" DESC
  `;

  // The left join preserves the total even when the requested page is empty.
  const rows = result.flatMap((entry) => {
    if (entry.id === null) return [];
    const { unreadmsgcount, ...row } = entry;
    return [row];
  });

  return {
    unreadmsgcount: result[0]?.unreadmsgcount ?? 0,
    items: rows.slice(0, limit).map((row) => {
      const bookingCount = row.type === "BOOKING_CONFIRMED" ? row.notificationIds.length : null;
      const data = objectData(row.data);
      return {
        ...row,
        title: bookingCount && bookingCount > 1
          ? `${bookingCount} new bookings · ${data?.eventTitle ?? "Event"}`
          : row.title,
        subtitle: row.body,
        isRead: row.readAt !== null,
        bookingCount,
      };
    }),
    pagination: { page, limit, hasMore: rows.length > limit },
  };
}

export async function readNotification(scope: NotificationScope, notificationId: string, members: string[]) {
  return prisma.$transaction(async (tx) => {
    const anchor = await tx.organizerNotification.findFirst({
      where: { ...scope, id: notificationId },
      select: { data: true, type: true },
    });
    if (!anchor) return null;

    const eventDateId = objectData(anchor.data)?.eventDateId;
    const groupFilter: Prisma.OrganizerNotificationWhereInput =
      anchor.type === "BOOKING_CONFIRMED" && typeof eventDateId === "string"
        ? { type: "BOOKING_CONFIRMED", data: { path: ["eventDateId"], equals: eventDateId } }
        : { id: notificationId };
    const result = await tx.organizerNotification.updateMany({
      where: {
        ...scope,
        readAt: null,
        AND: [{ id: { in: [...new Set([notificationId, ...members])] } }, groupFilter],
      },
      data: { readAt: new Date() },
    });
    return { notificationId, updatedCount: result.count };
  });
}

function objectData(data: Prisma.JsonValue) {
  return data && typeof data === "object" && !Array.isArray(data) ? data : null;
}

export async function notifyBookingConfirmed(
  tx: Prisma.TransactionClient,
  booking: { id: string; eventId: string; eventDateId: string },
) {
  const date = await tx.eventDate.findUnique({
    where: { id: booking.eventDateId },
    select: {
      eventId: true,
      totalGuestCapacity: true,
      event: {
        select: {
          title: true,
          totalCapacity: true,
          businessDetails: { select: { id: true, partnerId: true } },
        },
      },
    },
  });
  const business = date?.event.businessDetails;
  if (!date || date.eventId !== booking.eventId || !business) return;

  const totals = await tx.eventBookingTicket.aggregate({
    where: {
      booking: { eventId: booking.eventId, eventDateId: booking.eventDateId, paymentStatus: "PAID",
        status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED", "COMPLETED", "ATTENDED"] } },
      status: { in: ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "ATTENDED", "NO_SHOW"] },
    },
    _sum: { guestCount: true },
  });
  const sold = totals._sum.guestCount ?? 0;
  const capacity = date.totalGuestCapacity ?? date.event.totalCapacity;
  const eventTitle = date.event.title ?? "Event";
  await tx.organizerNotification.create({
    data: {
      partnerId: business.partnerId,
      businessId: business.id,
      type: "BOOKING_CONFIRMED",
      title: `New booking · ${eventTitle}`,
      body: capacity === null ? `${sold} sold` : `${sold} of ${capacity} sold`,
      data: { bookingId: booking.id, eventId: booking.eventId, eventDateId: booking.eventDateId, eventTitle, sold, capacity },
    },
  });
}
