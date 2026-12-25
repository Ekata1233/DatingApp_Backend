import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import type { HostReviewInput, ReviewCard, ReviewQuery, ReviewScope } from "./host-review.types";

export const findReviewBooking = (bookingId: string, userId: string) =>
  prisma.eventBooking.findFirst({
    where: { id: bookingId, userId, event: { isDeleted: false, deletedAt: null } },
    select: {
      id: true, userId: true, eventId: true, eventDateId: true,
      paymentStatus: true, status: true,
      eventDate: { select: { eventId: true, status: true, endDateTime: true } },
      event: {
        select: {
          hostId: true, status: true,
          hosts: {
            where: { status: { in: ["ACTIVE", "COMPLETED"] }, removedAt: null },
            select: { hostId: true },
          },
        },
      },
    },
  });

type Booking = NonNullable<Awaited<ReturnType<typeof findReviewBooking>>>;

// HostReview is not in the generated client. Bind all values through Prisma SQL.
export const insertHostReview = async (booking: Booking, hostId: string, input: HostReviewInput) => {
  const [review] = await prisma.$queryRaw<Omit<ReviewCard, "hostName" | "hostPhotoUrl" | "eventTitle" | "reviewerName">[]>`
    INSERT INTO host_reviews
      (id, "hostId", "userId", "eventId", "eventDateId", "bookingId",
       rating, comment, "isAnonymous", "isVerifiedGuest", "updatedAt")
    VALUES
      (${randomUUID()}::uuid, ${hostId}::uuid, ${booking.userId}::uuid,
       ${booking.eventId}::uuid, ${booking.eventDateId}::uuid, ${booking.id}::uuid,
       ${input.rating}::int, ${input.comment ?? null}, ${input.isAnonymous}, true, CURRENT_TIMESTAMP)
    ON CONFLICT ("hostId", "userId", "eventDateId") DO NOTHING
    RETURNING id, "hostId", "eventId", "eventDateId", rating, comment,
              "isAnonymous", "isVerifiedGuest", reply, "repliedAt", "createdAt"
  `;
  return review;
};

export const listHostReviews = async (scope: ReviewScope, query: ReviewQuery) => {
  const filters = [
    Prisma.sql`r.status = 'PUBLISHED' AND NOT r."isDeleted" AND r."deletedAt" IS NULL`,
  ];
  if ("userId" in scope) filters.push(Prisma.sql`r."userId" = ${scope.userId}::uuid`);
  const hostId = "hostId" in scope ? scope.hostId : query.hostId;
  if (hostId) filters.push(Prisma.sql`r."hostId" = ${hostId}::uuid`);
  if (query.eventId) filters.push(Prisma.sql`r."eventId" = ${query.eventId}::uuid`);
  if (query.eventDateId) filters.push(Prisma.sql`r."eventDateId" = ${query.eventDateId}::uuid`);

  const where = Prisma.join(filters, " AND ");
  const { page, limit } = query;
  const [[summary], items] = await prisma.$transaction([
    prisma.$queryRaw<{ total: number; averageRating: number }[]>`
      SELECT COUNT(*)::int AS total, COALESCE(ROUND(AVG(r.rating), 2), 0)::float8 AS "averageRating"
      FROM host_reviews r WHERE ${where}
    `,
    prisma.$queryRaw<ReviewCard[]>`
      SELECT r.id, r."hostId", h."fullName" AS "hostName", h."photoUrl" AS "hostPhotoUrl",
             r."eventId", r."eventDateId", e.title AS "eventTitle",
             CASE WHEN r."isAnonymous" THEN NULL ELSE u.full_name END AS "reviewerName",
             r.rating, r.comment, r."isAnonymous", r."isVerifiedGuest",
             r.reply, r."repliedAt", r."createdAt"
      FROM host_reviews r
      JOIN hosts h ON h.id = r."hostId"
      JOIN events e ON e.id = r."eventId"
      JOIN users u ON u.id = r."userId"
      WHERE ${where}
      ORDER BY r."createdAt" DESC, r.id DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}
    `,
  ], { isolationLevel: "RepeatableRead" });

  return { ...summary, items, page, limit, hasMore: page * limit < summary.total };
};
