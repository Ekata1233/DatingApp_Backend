/*
  Warnings:

  - You are about to drop the column `actionTaken` on the `UserReport` table. All the data in the column will be lost.
  - Changed the type of `reason` on the `UserReport` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- CreateEnum
CREATE TYPE "UserReportReason" AS ENUM ('FINANCIAL_FRAUD', 'FAKE_IDENTITY', 'EMOTIONAL_FRAUD', 'HARASSMENT', 'SUSPICIOUS');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ReportStatus" ADD VALUE 'VERIFIED';
ALTER TYPE "ReportStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "UserReport" DROP COLUMN "actionTaken",
ADD COLUMN     "alsoBlock" BOOLEAN NOT NULL DEFAULT false,
DROP COLUMN "reason",
ADD COLUMN     "reason" "UserReportReason" NOT NULL;

-- CreateIndex
CREATE INDEX "UserReport_reason_idx" ON "UserReport"("reason");

-- CreateIndex
CREATE INDEX "UserReport_reportedId_status_idx" ON "UserReport"("reportedId", "status");

-- CreateIndex
CREATE INDEX "UserReport_reportedId_reason_status_idx" ON "UserReport"("reportedId", "reason", "status");
