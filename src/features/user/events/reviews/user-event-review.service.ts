import {
  EventBookingPaymentStatus,
  EventBookingStatus,
  EventDateStatus,
  EventStatus,
} from "@prisma/client";
import { prisma } from "../../../../prisma/prismaClient";
import {
  EventReviewInput,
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
      event: { select: { businessDetailsId: true, status: true } },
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

  return prisma.eventReview.create({
    data: {
      ...input,
      userId: reference.userId,
      eventId: booking.eventId,
      eventDateId: booking.eventDateId,
      isVerified: true,
    },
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

  return prisma.businessReview.create({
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
};
