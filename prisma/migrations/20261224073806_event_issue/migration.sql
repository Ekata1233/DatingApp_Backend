-- CreateEnum
CREATE TYPE "EventIncidentType" AS ENUM ('GUEST_MISCONDUCT_HARASSMENT', 'INJURY_OR_MEDICAL', 'TICKET_MISUSE', 'VENUE_SAFETY_CONCERN', 'PROPERTY_DAMAGE', 'OTHER');

-- CreateTable
CREATE TABLE "event_incident_reports" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "eventDateId" UUID NOT NULL,
    "reportedById" UUID NOT NULL,
    "reportedByRole" VARCHAR(20) NOT NULL,
    "incidentType" "EventIncidentType" NOT NULL,
    "guestId" UUID,
    "details" TEXT NOT NULL,
    "mediaUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "adminNote" TEXT,
    "reviewedBy" UUID,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_incident_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_incident_reports_eventId_idx" ON "event_incident_reports"("eventId");

-- CreateIndex
CREATE INDEX "event_incident_reports_eventDateId_idx" ON "event_incident_reports"("eventDateId");

-- CreateIndex
CREATE INDEX "event_incident_reports_reportedById_idx" ON "event_incident_reports"("reportedById");

-- CreateIndex
CREATE INDEX "event_incident_reports_guestId_idx" ON "event_incident_reports"("guestId");

-- CreateIndex
CREATE INDEX "event_incident_reports_incidentType_idx" ON "event_incident_reports"("incidentType");

-- CreateIndex
CREATE INDEX "event_incident_reports_status_idx" ON "event_incident_reports"("status");

-- CreateIndex
CREATE INDEX "event_incident_reports_createdAt_idx" ON "event_incident_reports"("createdAt");

-- CreateIndex
CREATE INDEX "event_incident_reports_eventId_status_idx" ON "event_incident_reports"("eventId", "status");

-- CreateIndex
CREATE INDEX "event_incident_reports_guestId_status_idx" ON "event_incident_reports"("guestId", "status");

-- AddForeignKey
ALTER TABLE "event_incident_reports" ADD CONSTRAINT "event_incident_reports_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_incident_reports" ADD CONSTRAINT "event_incident_reports_eventDateId_fkey" FOREIGN KEY ("eventDateId") REFERENCES "event_dates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_incident_reports" ADD CONSTRAINT "event_incident_reports_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
