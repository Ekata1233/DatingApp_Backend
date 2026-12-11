import { Prisma } from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";

const ratingValues = [5, 4, 3, 2, 1];

function publishedReviews(businessId: string): Prisma.BusinessReviewWhereInput {
  return { businessId, status: "PUBLISHED", isDeleted: false, deletedAt: null };
}

export async function getOrganizerReviews(businessId: string, { page, limit }: { page: number; limit: number }) {
  const where = { ...publishedReviews(businessId), rating: { in: ratingValues } };
  const [groups, reviews] = await prisma.$transaction(async tx => {
    const groups = await tx.businessReview.groupBy({
      by: ["rating"],
      where,
      _count: { _all: true },
    });
    const reviews = await tx.businessReview.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true, eventId: true, eventDateId: true, rating: true, comment: true, photos: true,
        isVerifiedGuest: true, isAnonymous: true, createdAt: true, reply: true, repliedAt: true,
        user: { select: { full_name: true } },
        event: { select: { title: true } },
      },
    });
    return [groups, reviews] as const;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  const countByRating = new Map(groups.map(({ rating, _count }) => [rating, _count._all]));
  const ratingBreakdown = ratingValues.map(rating => ({ rating, count: countByRating.get(rating) ?? 0 }));
  const totalReviews = ratingBreakdown.reduce((total, { count }) => total + count, 0);
  const ratingSum = ratingBreakdown.reduce((total, { rating, count }) => total + rating * count, 0);

  return {
    summary: {
      averageRating: totalReviews ? Number((ratingSum / totalReviews).toFixed(1)) : null,
      totalReviews,
      ratingBreakdown,
    },
    items: reviews.map(({ user, event, ...review }) => ({
      ...review,
      reviewerName: review.isAnonymous ? "Anonymous guest" : user.full_name?.trim() || "Guest",
      eventTitle: event.title,
    })),
    pagination: {
      page, limit, total: totalReviews, totalPages: Math.ceil(totalReviews / limit),
      hasNextPage: page * limit < totalReviews,
    },
  };
}

export async function replyToOrganizerReview(businessId: string, reviewId: string, reply: string) {
  const where = { ...publishedReviews(businessId), id: reviewId };

  return prisma.$transaction(async tx => {
    const updated = await tx.businessReview.updateMany({
      where: { ...where, reply: null },
      data: { reply, repliedAt: new Date() },
    });
    const review = await tx.businessReview.findFirst({
      where,
      select: { id: true, reply: true, repliedAt: true },
    });

    if (!review) return { status: "NOT_FOUND" } as const;
    if (review.reply !== reply) return { status: "ALREADY_REPLIED" } as const;
    return { status: "SAVED", review, created: updated.count > 0 } as const;
  });
}
