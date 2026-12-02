-- CreateEnum
CREATE TYPE "EventRefundMethod" AS ENUM ('WALLET', 'BANK_TRANSFER');

-- AlterTable
ALTER TABLE "EventBooking" ADD COLUMN     "cancellationCharge" DECIMAL(10,2),
ADD COLUMN     "refundAdminNote" TEXT,
ADD COLUMN     "refundMethod" "EventRefundMethod",
ADD COLUMN     "refundPayoutMethodId" UUID,
ADD COLUMN     "refundPercentage" DECIMAL(5,2),
ADD COLUMN     "refundProcessedAt" TIMESTAMP(3),
ADD COLUMN     "refundProcessedById" UUID;

-- AlterTable
ALTER TABLE "partner_event_categories" ADD COLUMN     "description" TEXT,
ADD COLUMN     "imageUrl" TEXT;

-- CreateIndex
CREATE INDEX "EventBooking_refundMethod_refundStatus_idx" ON "EventBooking"("refundMethod", "refundStatus");

-- CreateIndex
CREATE INDEX "EventBooking_refundStatus_refundRequestedAt_idx" ON "EventBooking"("refundStatus", "refundRequestedAt");
