-- CreateEnum
CREATE TYPE "WithdrawalMethod" AS ENUM ('BANK_ACCOUNT', 'UPI');

-- CreateEnum
CREATE TYPE "WithdrawalStatus" AS ENUM ('PENDING', 'APPROVED', 'PROCESSING', 'PROCESSED', 'REJECTED', 'FAILED', 'REVERSED');

-- AlterEnum
ALTER TYPE "TransactionSource" ADD VALUE 'WITHDRAWAL_REVERSAL';

-- CreateTable
CREATE TABLE "WalletWithdrawal" (
    "id" UUID NOT NULL,
    "withdrawalNumber" TEXT NOT NULL,
    "walletId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "serviceChargePercent" DECIMAL(5,2) NOT NULL DEFAULT 25,
    "serviceChargeAmount" DECIMAL(12,2) NOT NULL,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "method" "WithdrawalMethod" NOT NULL,
    "status" "WithdrawalStatus" NOT NULL DEFAULT 'PENDING',
    "accountHolderName" TEXT,
    "bankName" TEXT,
    "accountNumber" TEXT,
    "ifscCode" TEXT,
    "upiId" TEXT,
    "debitTransactionId" UUID NOT NULL,
    "reversalTransactionId" UUID,
    "reviewedBy" UUID,
    "reviewedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "adminRemarks" TEXT,
    "paymentReferenceNumber" TEXT,
    "paymentScreenshotUrl" TEXT,
    "paymentRemarks" TEXT,
    "paidAmount" DECIMAL(12,2),
    "paidBy" UUID,
    "paidAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversedBy" UUID,
    "reversalReason" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletWithdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletWithdrawal_withdrawalNumber_key" ON "WalletWithdrawal"("withdrawalNumber");

-- CreateIndex
CREATE UNIQUE INDEX "WalletWithdrawal_debitTransactionId_key" ON "WalletWithdrawal"("debitTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "WalletWithdrawal_reversalTransactionId_key" ON "WalletWithdrawal"("reversalTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "WalletWithdrawal_paymentReferenceNumber_key" ON "WalletWithdrawal"("paymentReferenceNumber");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_walletId_status_createdAt_idx" ON "WalletWithdrawal"("walletId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_status_createdAt_idx" ON "WalletWithdrawal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_method_idx" ON "WalletWithdrawal"("method");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_reviewedBy_idx" ON "WalletWithdrawal"("reviewedBy");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_paidBy_idx" ON "WalletWithdrawal"("paidBy");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_paidAt_idx" ON "WalletWithdrawal"("paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "WalletWithdrawal_walletId_idempotencyKey_key" ON "WalletWithdrawal"("walletId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "WalletWithdrawal" ADD CONSTRAINT "WalletWithdrawal_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletWithdrawal" ADD CONSTRAINT "WalletWithdrawal_debitTransactionId_fkey" FOREIGN KEY ("debitTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletWithdrawal" ADD CONSTRAINT "WalletWithdrawal_reversalTransactionId_fkey" FOREIGN KEY ("reversalTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
