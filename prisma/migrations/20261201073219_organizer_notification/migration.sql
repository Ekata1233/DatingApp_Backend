-- CreateEnum
CREATE TYPE "OrganizerNotificationType" AS ENUM ('BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'EVENT_REMINDER', 'EVENT_APPROVED', 'EVENT_CHANGES_REQUESTED', 'HOST_INVITATION_ACCEPTED', 'REVIEW_RECEIVED', 'PAYOUT_SCHEDULED', 'PAYOUT_PAID', 'SYSTEM');

-- CreateTable
CREATE TABLE "organizer_notifications" (
    "id" UUID NOT NULL,
    "partnerId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "type" "OrganizerNotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizer_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "organizer_notifications_partnerId_businessId_createdAt_idx" ON "organizer_notifications"("partnerId", "businessId", "createdAt");

-- CreateIndex
CREATE INDEX "organizer_notifications_partnerId_businessId_readAt_idx" ON "organizer_notifications"("partnerId", "businessId", "readAt");

-- AddForeignKey
ALTER TABLE "organizer_notifications" ADD CONSTRAINT "organizer_notifications_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "event_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizer_notifications" ADD CONSTRAINT "organizer_notifications_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business_details"("id") ON DELETE CASCADE ON UPDATE CASCADE;
