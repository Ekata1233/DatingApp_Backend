-- CreateEnum
CREATE TYPE "OrganizerAttentionType" AS ENUM ('EVENT_CHANGES_REQUESTED', 'EVENT_SETUP_INCOMPLETE', 'EVENT_DATE_ACTION_REQUIRED', 'DOCUMENT_CHANGES_REQUESTED', 'BUSINESS_VERIFICATION_REQUIRED', 'HOST_ASSIGNMENT_REQUIRED', 'HOST_INVITATION_PENDING', 'REFUND_PENDING', 'PAYOUT_FAILED', 'BANK_DETAILS_REQUIRED', 'GUEST_REVIEW_PENDING', 'EVENT_REPORT_RECEIVED', 'SOS_REPORTED', 'SYSTEM');

-- CreateEnum
CREATE TYPE "OrganizerAttentionPriority" AS ENUM ('URGENT', 'HIGH', 'NORMAL', 'LOW');

-- CreateEnum
CREATE TYPE "OrganizerAttentionStatus" AS ENUM ('PENDING', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "OrganizerAttentionActionType" AS ENUM ('FIX_EVENT', 'VIEW_EVENT', 'COMPLETE_EVENT_SETUP', 'UPDATE_DOCUMENTS', 'ASSIGN_HOST', 'VIEW_HOST_INVITATION', 'PROCESS_REFUND', 'VIEW_PAYOUT', 'UPDATE_BANK_DETAILS', 'REPLY_TO_REVIEW', 'VIEW_REPORT', 'VIEW_INCIDENT', 'VIEW_DETAILS');

-- CreateTable
CREATE TABLE "organizer_attentions" (
    "id" UUID NOT NULL,
    "partnerId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "eventId" UUID,
    "eventDateId" UUID,
    "type" "OrganizerAttentionType" NOT NULL,
    "priority" "OrganizerAttentionPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "OrganizerAttentionStatus" NOT NULL DEFAULT 'PENDING',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "actionType" "OrganizerAttentionActionType",
    "actionLabel" TEXT,
    "metadata" JSONB,
    "sourceKey" TEXT NOT NULL,
    "isDismissible" BOOLEAN NOT NULL DEFAULT false,
    "dueAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizer_attentions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizer_attentions_sourceKey_key" ON "organizer_attentions"("sourceKey");

-- CreateIndex
CREATE INDEX "organizer_attentions_partnerId_businessId_status_idx" ON "organizer_attentions"("partnerId", "businessId", "status");

-- CreateIndex
CREATE INDEX "organizer_attentions_businessId_status_priority_createdAt_idx" ON "organizer_attentions"("businessId", "status", "priority", "createdAt");

-- CreateIndex
CREATE INDEX "organizer_attentions_businessId_status_type_idx" ON "organizer_attentions"("businessId", "status", "type");

-- CreateIndex
CREATE INDEX "organizer_attentions_eventId_type_status_idx" ON "organizer_attentions"("eventId", "type", "status");

-- CreateIndex
CREATE INDEX "organizer_attentions_eventDateId_type_status_idx" ON "organizer_attentions"("eventDateId", "type", "status");

-- CreateIndex
CREATE INDEX "organizer_attentions_status_dueAt_idx" ON "organizer_attentions"("status", "dueAt");

-- AddForeignKey
ALTER TABLE "organizer_attentions" ADD CONSTRAINT "organizer_attentions_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "event_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizer_attentions" ADD CONSTRAINT "organizer_attentions_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business_details"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizer_attentions" ADD CONSTRAINT "organizer_attentions_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizer_attentions" ADD CONSTRAINT "organizer_attentions_eventDateId_fkey" FOREIGN KEY ("eventDateId") REFERENCES "event_dates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
