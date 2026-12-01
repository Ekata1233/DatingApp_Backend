-- CreateEnum
CREATE TYPE "EventReportReason" AS ENUM ('MISLEADING_INFORMATION', 'FAKE_EVENT', 'SAFETY_CONCERN', 'INAPPROPRIATE_CONTENT', 'HARASSMENT_OR_DISCRIMINATION', 'PAYMENT_ISSUE', 'EVENT_NOT_AS_DESCRIBED', 'SPAM', 'OTHER');

-- CreateEnum
CREATE TYPE "EventReportStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "EventReportAction" AS ENUM ('NONE', 'WARN_ORGANIZER', 'REQUEST_EVENT_CHANGES', 'PAUSE_EVENT', 'CANCEL_EVENT_DATE', 'CANCEL_EVENT', 'SUSPEND_ORGANIZER');

-- CreateTable
CREATE TABLE "event_reports" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eventDateId" UUID,
    "bookingId" UUID,
    "reason" "EventReportReason" NOT NULL,
    "description" TEXT,
    "evidencePhotos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "EventReportStatus" NOT NULL DEFAULT 'PENDING',
    "adminAction" "EventReportAction" NOT NULL DEFAULT 'NONE',
    "adminNote" TEXT,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_reports_eventId_status_idx" ON "event_reports"("eventId", "status");

-- CreateIndex
CREATE INDEX "event_reports_eventDateId_status_idx" ON "event_reports"("eventDateId", "status");

-- CreateIndex
CREATE INDEX "event_reports_userId_createdAt_idx" ON "event_reports"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "event_reports_status_createdAt_idx" ON "event_reports"("status", "createdAt");

-- CreateIndex
CREATE INDEX "event_reports_reason_status_idx" ON "event_reports"("reason", "status");

-- CreateIndex
CREATE INDEX "event_reports_bookingId_idx" ON "event_reports"("bookingId");

-- CreateIndex
CREATE INDEX "event_reports_reviewedById_idx" ON "event_reports"("reviewedById");

-- AddForeignKey
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_eventDateId_fkey" FOREIGN KEY ("eventDateId") REFERENCES "event_dates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "EventBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
