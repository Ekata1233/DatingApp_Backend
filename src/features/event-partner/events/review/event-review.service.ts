import { EventReviewStatus, Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import type { GetEventReviewsInput } from "./event-review.types";

const ratingValues = [5, 4, 3, 2, 1];

export const getEventReviews = async ({
  eventId,
  businessId,
  page,
  limit,
}: GetEventReviewsInput) => prisma.$transaction(async (tx) => {
  const event = await tx.event.findFirst({
    where: { id: eventId, businessDetailsId: businessId, isDeleted: false, deletedAt: null },
    select: { id: true, title: true },
  });

  if (!event) {
    return null;
  }

  const where = {
    eventId,
    status: EventReviewStatus.PUBLISHED,
    rating: { in: ratingValues },
  };
  const groups = await tx.eventReview.groupBy({
    by: ["rating"],
    where,
    _count: { _all: true },
  });
  const countsByRating = new Map(groups.map((group) => [group.rating, group._count._all]));
  const ratingBreakdown = ratingValues.map((rating) => ({
    rating,
    count: countsByRating.get(rating) ?? 0,
  }));
  const totalReviews = ratingBreakdown.reduce((total, { count }) => total + count, 0);
  const ratingSum = ratingBreakdown.reduce((total, { rating, count }) => total + rating * count, 0);

  const reviews = await tx.eventReview.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * limit,
    take: limit,
    select: {
      id: true,
      eventDateId: true,
      rating: true,
      title: true,
      review: true,
      photos: true,
      isVerified: true,
      createdAt: true,
      organizerReply: true,
      repliedAt: true,
      user: { select: { full_name: true } },
    },
  });

  return {
    event,
    summary: {
      averageRating: totalReviews ? Number((ratingSum / totalReviews).toFixed(1)) : null,
      totalReviews,
      ratingBreakdown,
    },
    items: reviews.map(({ user, ...review }) => ({
      ...review,
      reviewerName: user.full_name?.trim() || "Guest",
      eventTitle: event.title,
    })),
    pagination: {
      page,
      limit,
      total: totalReviews,
      totalPages: Math.ceil(totalReviews / limit),
      hasNextPage: page * limit < totalReviews,
    },
  };
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
