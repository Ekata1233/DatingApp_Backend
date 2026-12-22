import { Prisma, TransactionSource } from "@prisma/client";
import { randomUUID } from "crypto";

import { prisma } from "../../../prisma/prismaClient";

import {
  calculateWithdrawalAmounts,
  encryptWithdrawalDestination,
  WithdrawalError,
} from "./withdrawal.helper";

import type {
  CreateWithdrawalInput,
  GetWithdrawalsQuery,
  WithdrawalRecord,
} from "./withdrawal.types";

// ======================================================
// WITHDRAWAL TRANSACTION CONTEXT
// ======================================================

type WithdrawalTransactionClient = Prisma.TransactionClient;
export function runWithdrawalTransaction<T>(
  operation: (tx: WithdrawalTransactionClient) => Promise<T>,
) {
  return prisma.$transaction(operation);
}

// ======================================================
// GET ORIGINAL DEBIT FOR AN IDEMPOTENT RETRY
// ======================================================

export function getWithdrawalDebitTransaction(
  tx: WithdrawalTransactionClient,
  debitTransactionId: string,
) {
  return tx.walletTransaction.findUniqueOrThrow({
    where: { id: debitTransactionId },
  });
}

// ======================================================
// GET USER WALLET
// ======================================================

export function getWithdrawalWalletByUserId(userId: string) {
  return prisma.wallet.findUnique({
    where: { userId },
  });
}

// ======================================================
// LOCK WALLET BEFORE CHECKING THE BALANCE
// ======================================================

export async function lockWalletForWithdrawal(
  tx: WithdrawalTransactionClient,
  userId: string,
) {
  const [row] = await tx.$queryRaw<
    { id: string; balance: Prisma.Decimal }[]
  >`
    SELECT id, balance
    FROM "Wallet"
    WHERE "userId" = ${userId}::uuid
    FOR UPDATE
  `;
  if (!row) {
    throw new WithdrawalError(400, "No withdrawable balance");
  }
  return row;
}

// ======================================================
// UPDATE BALANCE AND RECORD WITHDRAWAL OR REFUND
// ======================================================

export async function createWithdrawalWalletTransaction(
  tx: WithdrawalTransactionClient,
  walletId: string,
  amount: Prisma.Decimal,
  referenceId: string,
  type: "WITHDRAW" | "REFUND",
) {
  const isDebit = type === "WITHDRAW";
  const { balance } = await tx.wallet.update({
    where: { id: walletId },
    data: {
      balance: isDebit ? { decrement: amount } : { increment: amount },
    },
  });
  if (isDebit && balance.isNegative()) {
    throw new WithdrawalError(400, "Insufficient wallet balance");
  }
  // Older generated clients can only read WITHDRAWAL for both ledger directions.
  const source =
    !isDebit && "WITHDRAWAL_REVERSAL" in TransactionSource
      ? (TransactionSource.WITHDRAWAL_REVERSAL as TransactionSource)
      : TransactionSource.WITHDRAWAL;
  return tx.walletTransaction.create({
    data: {
      walletId,
      amount,
      referenceId,
      type,
      source,
      status: "SUCCESS",
      description: isDebit
        ? "Withdrawal requested"
        : "Withdrawal refunded",
      balanceBefore: isDebit
        ? balance.plus(amount)
        : balance.minus(amount),
      balanceAfter: balance,
    },
  });
}

// ======================================================
// CHECK WITHDRAWAL IDEMPOTENCY KEY
// ======================================================

export function findWithdrawalByIdempotencyKey(
  tx: WithdrawalTransactionClient,
  walletId: string,
  key: string,
) {
  return tx.$queryRaw<
    WithdrawalRecord[]
  >`SELECT * FROM "WalletWithdrawal"
    WHERE "walletId" = ${walletId}::uuid AND "idempotencyKey" = ${key}`;
}

// ======================================================
// CREATE WITHDRAWAL REQUEST
// ======================================================

export async function insertWithdrawalRequest(
  tx: WithdrawalTransactionClient,
  walletId: string,
  input: CreateWithdrawalInput,
  quote: ReturnType<typeof calculateWithdrawalAmounts>,
) {
  const id = randomUUID();
  const debit = await createWithdrawalWalletTransaction(
    tx,
    walletId,
    input.amount,
    id,
    "WITHDRAW",
  );
  const bank = encryptWithdrawalDestination(input);
  const [row] = await tx.$queryRaw<WithdrawalRecord[]>`
    INSERT INTO "WalletWithdrawal" (
      id,
      "withdrawalNumber",
      "walletId",
      amount,
      "serviceChargePercent",
      "serviceChargeAmount",
      "netAmount",
      method,
      status,
      "accountHolderName",
      "bankName",
      "accountNumber",
      "ifscCode",
      "upiId",
      "debitTransactionId",
      "idempotencyKey",
      "updatedAt"
    ) VALUES (
      ${id}::uuid,
      ${"WD-" + id},
      ${walletId}::uuid,
      ${input.amount},
      ${quote.serviceChargePercent},
      ${quote.serviceChargeAmount},
      ${quote.netAmount},
      ${input.method}::"WithdrawalMethod",
      'PENDING',
      ${bank.accountHolderName},
      ${bank.bankName},
      ${bank.accountNumber},
      ${bank.ifscCode},
      ${bank.upiId},
      ${debit.id}::uuid,
      ${input.idempotencyKey},
      NOW()
    )
    RETURNING *
  `;
  return row;
}

// ======================================================
// GET USER WITHDRAWAL HISTORY
// ======================================================

export async function getUserWithdrawals(
  userId: string,
  { status, page, limit }: GetWithdrawalsQuery,
) {
  const where = Prisma.sql`FROM "WalletWithdrawal" w JOIN "Wallet" a ON a.id=w."walletId"
    WHERE a."userId"=${userId}::uuid
    ${status ? Prisma.sql`AND w.status=${status}::"WithdrawalStatus"` : Prisma.empty}`;
  return prisma.$transaction(
    [
      prisma.$queryRaw<
        WithdrawalRecord[]
      >`SELECT w.* ${where} ORDER BY w."createdAt" DESC,w.id
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      prisma.$queryRaw<
        { total: number }[]
      >`SELECT count(*)::int total ${where}`,
    ],
    { isolationLevel: "RepeatableRead" },
  );
}

// ======================================================
// GET USER WITHDRAWAL DETAILS
// ======================================================

export function getUserWithdrawalById(userId: string, id: string) {
  return prisma.$queryRaw<WithdrawalRecord[]>`
    SELECT w.*
    FROM "WalletWithdrawal" w
    JOIN "Wallet" a ON a.id = w."walletId"
    WHERE a."userId" = ${userId}::uuid
      AND w.id = ${id}::uuid
  `;
}
