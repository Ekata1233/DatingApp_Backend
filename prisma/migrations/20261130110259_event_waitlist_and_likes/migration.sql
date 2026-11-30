/*
  Warnings:

  - A unique constraint covering the columns `[bookingId]` on the table `event_waitlists` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[eventDateId,userId,ticketType]` on the table `event_waitlists` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "event_waitlists" ADD COLUMN     "bookingId" UUID;

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "resumedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "hosts" ADD COLUMN     "deviceToken" TEXT,
ADD COLUMN     "photoUrl" TEXT;

-- CreateTable
CREATE TABLE "event_likes" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_likes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_likes_userId_createdAt_idx" ON "event_likes"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "event_likes_eventId_createdAt_idx" ON "event_likes"("eventId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "event_likes_eventId_userId_key" ON "event_likes"("eventId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "event_waitlists_bookingId_key" ON "event_waitlists"("bookingId");

-- CreateIndex
CREATE INDEX "event_waitlists_eventDateId_status_createdAt_idx" ON "event_waitlists"("eventDateId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "event_waitlists_status_expiresAt_idx" ON "event_waitlists"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "event_waitlists_eventDateId_userId_ticketType_key" ON "event_waitlists"("eventDateId", "userId", "ticketType");

-- AddForeignKey
ALTER TABLE "event_waitlists" ADD CONSTRAINT "event_waitlists_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "EventBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_likes" ADD CONSTRAINT "event_likes_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_likes" ADD CONSTRAINT "event_likes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
