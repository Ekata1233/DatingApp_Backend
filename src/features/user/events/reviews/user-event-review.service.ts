import {
  EventBookingPaymentStatus,
  EventBookingStatus,
  EventDateStatus,
  EventStatus,
  type Prisma,
} from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import {
  EventReviewInput,
  MyOrganizerReviewsQuery,
  OrganizerReviewInput,
  ReviewBooking,
  UserEventReviewError,
} from "./user-event-review.types";

const reviewableBookingStatuses = new Set<EventBookingStatus>([
  EventBookingStatus.CONFIRMED,
  EventBookingStatus.PARTIALLY_CANCELLED,
  EventBookingStatus.COMPLETED,
  EventBookingStatus.ATTENDED,
]);

const getReviewableBooking = async ({ bookingId, userId }: ReviewBooking) => {
  const booking = await prisma.eventBooking.findFirst({
    where: {
      id: bookingId,
      userId,
      event: { isDeleted: false, deletedAt: null },
    },
    select: {
      id: true,
      eventId: true,
      eventDateId: true,
      status: true,
      paymentStatus: true,
      user: { select: { full_name: true } },
      event: {
        select: {
          title: true,
          businessDetailsId: true,
          status: true,
          businessDetails: { select: { id: true, partnerId: true, brandName: true, tradeName: true, legalName: true } },
        },
      },
      eventDate: {
        select: { eventId: true, status: true, endDateTime: true },
      },
    },
  });

  if (!booking || booking.eventDate.eventId !== booking.eventId) {
    throw new UserEventReviewError(404, "Booking not found");
  }

  if (
    booking.paymentStatus !== EventBookingPaymentStatus.PAID ||
    !reviewableBookingStatuses.has(booking.status)
  ) {
    throw new UserEventReviewError(403, "An eligible paid booking is required to submit a review");
  }

  if (
    booking.event.status === EventStatus.CANCELLED ||
    booking.eventDate.status === EventDateStatus.CANCELLED
  ) {
    throw new UserEventReviewError(403, "Reviews are unavailable for cancelled events");
  }

  const { status, endDateTime } = booking.eventDate;
  if (status !== EventDateStatus.COMPLETED && (!endDateTime || endDateTime > new Date())) {
    throw new UserEventReviewError(403, "You can submit a review after the event ends");
  }

  return booking;
};

export const createEventReview = async (reference: ReviewBooking, input: EventReviewInput) => {
  const booking = await getReviewableBooking(reference);

  return prisma.$transaction(async (tx) => {
    const review = await tx.eventReview.create({
      data: {
        ...input,
        userId: reference.userId,
        eventId: booking.eventId,
        eventDateId: booking.eventDateId,
        isVerified: true,
      },
    });
    await notifyReview(tx, booking, review, "event");
    return review;
  });
};

export const createOrganizerReview = async (
  reference: ReviewBooking,
  input: OrganizerReviewInput,
) => {
  const booking = await getReviewableBooking(reference);
  const businessId = booking.event.businessDetailsId;

  if (!businessId) {
    throw new UserEventReviewError(404, "Organizer business not found for this booking");
  }

  return prisma.$transaction(async (tx) => {
    const review = await tx.businessReview.create({
      data: {
        ...input,
        businessId,
        userId: reference.userId,
        eventId: booking.eventId,
        eventDateId: booking.eventDateId,
        bookingId: booking.id,
        isVerifiedGuest: true,
      },
    });
    await notifyReview(tx, booking, review, "organizer", review.isAnonymous);
    return review;
  });
};

async function notifyReview(
  tx: Prisma.TransactionClient,
  booking: Awaited<ReturnType<typeof getReviewableBooking>>,
  review: { id: string; rating: number },
  target: "event" | "organizer",
  isAnonymous = false,
) {
  const business = booking.event.businessDetails;
  if (!business) return;

  const authorName = isAnonymous ? "Anonymous guest" : booking.user.full_name?.trim() || "Guest";
  const subject = target === "event" ? "review" : "organizer review";
  const body = target === "event"
    ? booking.event.title || "Event"
    : business.brandName || business.tradeName || business.legalName || "Organizer";

  await tx.organizerNotification.create({
    data: {
      partnerId: business.partnerId,
      businessId: business.id,
      type: "REVIEW_RECEIVED",
      title: `New ${review.rating}★ ${subject} from ${authorName}`,
      body,
      data: {
        target,
        reviewId: review.id,
        rating: review.rating,
        eventId: booking.eventId,
        eventDateId: booking.eventDateId,
      },
    },
  });
}

export const getMyOrganizerReviews = async (
  userId: string,
  { businessId, eventId, eventDateId, page, limit }: MyOrganizerReviewsQuery,
) => {
  const where: Prisma.BusinessReviewWhereInput = {
    userId, businessId, eventId, eventDateId,
    status: "PUBLISHED",
    isDeleted: false,
    deletedAt: null,
  };

  const [total, items] = await prisma.$transaction([
    prisma.businessReview.count({ where }),
    prisma.businessReview.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true, businessId: true, eventId: true, eventDateId: true, bookingId: true,
        rating: true, comment: true, photos: true, isAnonymous: true, isVerifiedGuest: true,
        reply: true, repliedAt: true, createdAt: true,
        business: { select: { brandName: true, tradeName: true, logoUrl: true } },
        event: { select: { title: true } },
      },
    }),
  ]);

  return { items, total, page, limit, hasMore: page * limit < total };
};
