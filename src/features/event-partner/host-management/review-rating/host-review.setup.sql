-- Apply once only if the supplied HostReview schema has not been deployed.
BEGIN;
CREATE TYPE "HostReviewStatus" AS ENUM ('PUBLISHED', 'HIDDEN', 'REJECTED');
CREATE TABLE host_reviews (
  id uuid PRIMARY KEY,
  "hostId" uuid NOT NULL REFERENCES hosts(id) ON UPDATE CASCADE,
  "userId" uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE,
  "eventId" uuid NOT NULL REFERENCES events(id) ON UPDATE CASCADE,
  "eventDateId" uuid NOT NULL REFERENCES event_dates(id) ON UPDATE CASCADE,
  "bookingId" uuid NOT NULL REFERENCES "EventBooking"(id) ON UPDATE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  "isVerifiedGuest" boolean NOT NULL DEFAULT false,
  "isAnonymous" boolean NOT NULL DEFAULT false,
  reply text,
  "repliedAt" timestamp(3),
  status "HostReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
  "isDeleted" boolean NOT NULL DEFAULT false,
  "deletedAt" timestamp(3),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL,
  UNIQUE ("hostId", "userId", "eventDateId")
);
CREATE INDEX ON host_reviews ("hostId", status, "isDeleted");
CREATE INDEX ON host_reviews ("userId");
CREATE INDEX ON host_reviews ("eventId");
CREATE INDEX ON host_reviews ("eventDateId");
CREATE INDEX ON host_reviews ("bookingId");
COMMIT;
