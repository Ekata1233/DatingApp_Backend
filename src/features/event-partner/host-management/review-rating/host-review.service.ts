import { findReviewBooking, insertHostReview, listHostReviews } from "./host-review.repository";
import { HostReviewError, HostReviewInput, ReviewQuery } from "./host-review.types";

export const createHostReviewService = async (
  userId: string, bookingId: string, input: HostReviewInput,
) => {
  const booking = await findReviewBooking(bookingId, userId);
  if (!booking || booking.eventDate.eventId !== booking.eventId) {
    throw new HostReviewError(404, "Booking not found");
  }

  const { event, eventDate } = booking;
  if (booking.paymentStatus !== "PAID" ||
      !["CONFIRMED", "PARTIALLY_CANCELLED", "COMPLETED", "ATTENDED"].includes(booking.status)) {
    throw new HostReviewError(403, "An eligible paid booking is required");
  }
  if (event.status === "CANCELLED" || eventDate.status === "CANCELLED") {
    throw new HostReviewError(403, "Cancelled events cannot be reviewed");
  }
  if (eventDate.status !== "COMPLETED" && (!eventDate.endDateTime || eventDate.endDateTime > new Date())) {
    throw new HostReviewError(403, "You can review the host after the event ends");
  }

  const assigned = new Set(event.hosts.map(host => host.hostId));
  if (event.hostId) assigned.add(event.hostId);
  if (!assigned.size) {
    throw new HostReviewError(400, "No eligible host is assigned to this booking's event");
  }

  const hostId = input.hostId?.toLowerCase() ?? event.hostId ??
    (assigned.size === 1 ? event.hosts[0].hostId : undefined);
  if (!hostId) {
    throw new HostReviewError(400, "Multiple hosts are assigned to this event. Provide hostId");
  }
  if (!assigned.has(hostId)) {
    throw new HostReviewError(400, "The supplied hostId is not assigned to this booking's event");
  }

  const review = await insertHostReview(booking, hostId, input);
  if (!review) throw new HostReviewError(409, "You already reviewed this host for this event date");
  return review;
};

export const getMyHostReviewsService = (userId: string, query: ReviewQuery) =>
  listHostReviews({ userId }, query);

export const getHostReviewsService = (hostId: string, query: ReviewQuery) =>
  listHostReviews({ hostId }, query);
