-- CreateEnum
CREATE TYPE "BusinessReviewStatus" AS ENUM ('PUBLISHED', 'HIDDEN', 'REJECTED');

-- CreateTable
CREATE TABLE "business_reviews" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "eventDateId" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isVerifiedGuest" BOOLEAN NOT NULL DEFAULT false,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "status" "BusinessReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_reviews_businessId_status_isDeleted_idx" ON "business_reviews"("businessId", "status", "isDeleted");

-- CreateIndex
CREATE INDEX "business_reviews_userId_idx" ON "business_reviews"("userId");

-- CreateIndex
CREATE INDEX "business_reviews_eventId_idx" ON "business_reviews"("eventId");

-- CreateIndex
CREATE INDEX "business_reviews_eventDateId_idx" ON "business_reviews"("eventDateId");

-- CreateIndex
CREATE INDEX "business_reviews_bookingId_idx" ON "business_reviews"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "business_reviews_businessId_userId_eventDateId_key" ON "business_reviews"("businessId", "userId", "eventDateId");

-- AddForeignKey
ALTER TABLE "business_reviews" ADD CONSTRAINT "business_reviews_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business_details"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_reviews" ADD CONSTRAINT "business_reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_reviews" ADD CONSTRAINT "business_reviews_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_reviews" ADD CONSTRAINT "business_reviews_eventDateId_fkey" FOREIGN KEY ("eventDateId") REFERENCES "event_dates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_reviews" ADD CONSTRAINT "business_reviews_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "EventBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
