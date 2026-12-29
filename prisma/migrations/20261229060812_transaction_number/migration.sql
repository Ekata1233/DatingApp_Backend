/*
  Warnings:

  - A unique constraint covering the columns `[transactionNumber]` on the table `Payment` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[transactionNumber]` on the table `WalletTransaction` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "transactionNumber" VARCHAR(50);

-- AlterTable
ALTER TABLE "WalletTransaction" ADD COLUMN     "transactionNumber" VARCHAR(50);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_transactionNumber_key" ON "Payment"("transactionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "WalletTransaction_transactionNumber_key" ON "WalletTransaction"("transactionNumber");
