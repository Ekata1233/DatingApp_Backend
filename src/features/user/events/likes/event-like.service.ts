import { Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import { getUserEventMembership } from "../userEvent.repository";
import type { LikedEventsQuery } from "./event-like.types";

async function getEventScope(userId: string, now: Date) {
  const { visibility } = await getUserEventMembership(userId, now);
  const dateWhere = {
    status: "SCHEDULED",
    startDateTime: { gt: now },
    OR: [{ reactivationId: null }, { reactivation: { status: "PUBLISHED" } }],
  } satisfies Prisma.EventDateWhereInput;

  const eventWhere = {
    status: "PUBLISHED",
visibility: {
  in:
    visibility === "VIP_AND_VIP_ELITE"
      ? ["FREE_AND_PREMIUM", "VIP_AND_VIP_ELITE"]
      : ["FREE_AND_PREMIUM"],
},    isDeleted: false,
    deletedAt: null,
    dates: { some: dateWhere },
  } satisfies Prisma.EventWhereInput;

  console.log("[EVENT SCOPE] Current Time:", now.toISOString());

console.log(
  "[EVENT SCOPE] Visibility:",
  JSON.stringify(visibility, null, 2),
);

console.log(
  "[EVENT SCOPE] Event Where:",
  JSON.stringify(eventWhere, null, 2),
);
  return { eventWhere, dateWhere };
}

export async function likeEvent(userId: string, eventId: string) {
  const { eventWhere } = await getEventScope(userId, new Date());
  try {
    return await prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({
        where: { ...eventWhere, id: eventId },
        select: { id: true },
      });
      if (!event) return null;

      await tx.eventLike.createMany({ data: { eventId, userId }, skipDuplicates: true });
      const debugEvent = await prisma.event.findUnique({
  where: {
    id: eventId,
  },
  select: {
    id: true,
    title: true,
    status: true,
    visibility: true,
    dates: {
      select: {
        id: true,
        status: true,
        startDateTime: true,
        endDateTime: true,
        reactivationId: true,
      },
    },
  },
});

console.log(
  "[LIKE EVENT] Event Details:",
  JSON.stringify(debugEvent, null, 2),
);
      return { eventId, isLiked: true };
    });
    
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return null;
    }
    throw error;
  }
}

export async function unlikeEvent(userId: string, eventId: string) {
  await prisma.eventLike.deleteMany({ where: { userId, eventId } });
  return { eventId, isLiked: false };
}

export async function getLikedEvents(userId: string, { page, limit }: LikedEventsQuery) {
  const { eventWhere, dateWhere } = await getEventScope(userId, new Date());
  const where = { userId, event: eventWhere };
  const skip = (page - 1) * limit;

  const [total, rows] = await prisma.$transaction([
    prisma.eventLike.count({ where }),
    prisma.eventLike.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        createdAt: true,
        event: {
          select: {
            id: true,
            title: true,
            eventDurationType: true,
            category: { select: { id: true, label: true, value: true, icon: true } },
            photos: {
              where: { photoType: "EVENT" },
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
              take: 1,
              select: { photoUrl: true },
            },
            dates: {
              where: dateWhere,
              orderBy: [{ startDateTime: "asc" }, { id: "asc" }],
              take: 1,
              select: { id: true, startDateTime: true, endDateTime: true, timezone: true },
            },
            venue: { select: { venueName: true, fullAddress: true } },
            tripDetails: { select: { pickupPoint: true, pickupCity: true } },
          },
        },
      },
    }),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  return {
    items: rows.map(({ createdAt, event: { id, photos, dates, ...event } }) => ({
      eventId: id,
      ...event,
      isLiked: true,
      likedAt: createdAt,
      imageUrl: photos[0]?.photoUrl ?? null,
      nextDate: dates[0] ?? null,
    })),
    pagination: { page, limit, total, hasMore: skip + limit < total },
  };
}
