-- AlterEnum
ALTER TYPE "TransactionSource" ADD VALUE 'EVENT_CANCELLATION';

-- CreateTable
CREATE TABLE "event_after" (
    "id" TEXT NOT NULL DEFAULT 'GLOBAL',
    "afterEventPrivacyMessage" TEXT,
    "afterEventSteps" JSONB NOT NULL DEFAULT '[]',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_after_pkey" PRIMARY KEY ("id")
);
