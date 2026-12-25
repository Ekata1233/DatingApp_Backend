-- CreateEnum
CREATE TYPE "HostReviewStatus" AS ENUM ('PUBLISHED', 'HIDDEN', 'REJECTED');

-- AlterTable
ALTER TABLE "hosts" ADD COLUMN     "averageRating" DECIMAL(3,2) NOT NULL DEFAULT 0,
ADD COLUMN     "totalReviews" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "host_reviews" (
    "id" UUID NOT NULL,
    "hostId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "eventDateId" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "isVerifiedGuest" BOOLEAN NOT NULL DEFAULT false,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "status" "HostReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "host_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "host_reviews_hostId_status_isDeleted_idx" ON "host_reviews"("hostId", "status", "isDeleted");

-- CreateIndex
CREATE INDEX "host_reviews_userId_idx" ON "host_reviews"("userId");

-- CreateIndex
CREATE INDEX "host_reviews_eventId_idx" ON "host_reviews"("eventId");

-- CreateIndex
CREATE INDEX "host_reviews_eventDateId_idx" ON "host_reviews"("eventDateId");

-- CreateIndex
CREATE INDEX "host_reviews_bookingId_idx" ON "host_reviews"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "host_reviews_hostId_userId_eventDateId_key" ON "host_reviews"("hostId", "userId", "eventDateId");

-- AddForeignKey
ALTER TABLE "host_reviews" ADD CONSTRAINT "host_reviews_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "hosts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "host_reviews" ADD CONSTRAINT "host_reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "host_reviews" ADD CONSTRAINT "host_reviews_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "host_reviews" ADD CONSTRAINT "host_reviews_eventDateId_fkey" FOREIGN KEY ("eventDateId") REFERENCES "event_dates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "host_reviews" ADD CONSTRAINT "host_reviews_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "EventBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
