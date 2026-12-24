BEGIN;

-- ======================================================
-- CREATE USER REPORT REASON ENUM
-- ======================================================

CREATE TYPE "UserReportReason" AS ENUM (
    'FINANCIAL_FRAUD',
    'FAKE_IDENTITY',
    'EMOTIONAL_FRAUD',
    'HARASSMENT',
    'SUSPICIOUS'
);

-- ======================================================
-- UPDATE REPORT STATUS ENUM
-- ======================================================

ALTER TYPE "ReportStatus" ADD VALUE 'VERIFIED';
ALTER TYPE "ReportStatus" ADD VALUE 'REJECTED';

-- ======================================================
-- MIGRATE EXISTING REPORT REASONS
-- ======================================================

UPDATE "UserReport"
SET "reason" = 'FAKE_IDENTITY'
WHERE "reason" = 'Fake profile or catfishing';

UPDATE "UserReport"
SET "reason" = 'HARASSMENT'
WHERE "reason" = 'Inappropriate messages';

-- ======================================================
-- CONVERT REASON COLUMN TO ENUM
-- ======================================================

ALTER TABLE "UserReport"
ALTER COLUMN "reason" TYPE "UserReportReason"
USING ("reason"::text::"UserReportReason");

ALTER TABLE "UserReport"
ALTER COLUMN "reason" SET NOT NULL;

-- ======================================================
-- ALTER TABLE
-- ======================================================

ALTER TABLE "UserReport"
DROP COLUMN "actionTaken",
ADD COLUMN "alsoBlock" BOOLEAN NOT NULL DEFAULT false;

-- ======================================================
-- CREATE INDEXES
-- ======================================================

CREATE INDEX IF NOT EXISTS "UserReport_reason_idx"
ON "UserReport"("reason");

CREATE INDEX IF NOT EXISTS "UserReport_reportedId_status_idx"
ON "UserReport"("reportedId", "status");

CREATE INDEX IF NOT EXISTS "UserReport_reportedId_reason_status_idx"
ON "UserReport"("reportedId", "reason", "status");

COMMIT;