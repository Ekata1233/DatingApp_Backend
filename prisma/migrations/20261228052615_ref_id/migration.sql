/*
  Warnings:

  - A unique constraint covering the columns `[referenceId]` on the table `EventBookingTicket` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "EventBookingTicket" ADD COLUMN     "referenceId" VARCHAR(50);

-- CreateIndex
CREATE UNIQUE INDEX "EventBookingTicket_referenceId_key" ON "EventBookingTicket"("referenceId");
