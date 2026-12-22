import { Prisma } from "@prisma/client";

import {
  calculateWithdrawalAmounts,
  decryptWithdrawalDestination,
  WITHDRAWAL_SERVICE_CHARGE_PERCENT,
  formatWithdrawalSummary,
  formatUserWithdrawalDetails,
  WithdrawalError,
} from "./withdrawal.helper";

import {
  runWithdrawalTransaction,
  getWithdrawalDebitTransaction,
  getWithdrawalWalletByUserId,
  lockWalletForWithdrawal,
  findWithdrawalByIdempotencyKey,
  insertWithdrawalRequest,
  getUserWithdrawals,
  getUserWithdrawalById,
} from "./withdrawal.repository";

import type {
  CreateWithdrawalInput,
  GetWithdrawalsQuery,
} from "./withdrawal.types";

// ======================================================
// GET WITHDRAWAL CONFIG
// ======================================================

export async function getWithdrawalConfigService(userId: string) {
  const wallet = await getWithdrawalWalletByUserId(userId);
  const balance = wallet?.balance ?? new Prisma.Decimal(0);
  return {
    withdrawableBalance: balance,
    serviceChargePercent: WITHDRAWAL_SERVICE_CHARGE_PERCENT,
    currency: "INR",
    methods: ["BANK_ACCOUNT", "UPI"],
    minAmount: "0.01",
    maxAmount: Prisma.Decimal.min(balance, "9999999999.99"),
  };
}

// ======================================================
// PREVIEW WITHDRAWAL
// ======================================================

export async function previewWithdrawalService(
  userId: string,
  amount: Prisma.Decimal,
) {
  const { withdrawableBalance } =
    await getWithdrawalConfigService(userId);

  return calculateWithdrawalAmounts(amount, withdrawableBalance);
}

// ======================================================
// CREATE WITHDRAWAL REQUEST
// ======================================================

export function createWithdrawalService(
  userId: string,
  input: CreateWithdrawalInput,
) {
  return runWithdrawalTransaction(async (tx) => {
    // Serialize retries and balance checks for the same wallet.
    const wallet = await lockWalletForWithdrawal(tx, userId);
    const [existing] = await findWithdrawalByIdempotencyKey(
      tx,
      wallet.id,
      input.idempotencyKey,
    );

    // Return the original balance only for a matching retry.
    if (existing) {
      if (
        !existing.amount.eq(input.amount) ||
        existing.method !== input.method ||
        Object.entries(decryptWithdrawalDestination(existing)).some(
          ([key, value]) => Reflect.get(input, key) !== value,
        )
      ) {
        throw new WithdrawalError(
          409,
          "Idempotency key already used for a different request",
        );
      }
      const debit = await getWithdrawalDebitTransaction(
        tx,
        existing.debitTransactionId,
      );
      return {
        ...formatWithdrawalSummary(existing),
        remainingBalance: debit.balanceAfter,
      };
    }

    // Debit the wallet and create the pending request in the same transaction.
    const quote = calculateWithdrawalAmounts(
      input.amount,
      wallet.balance,
    );
    const row = await insertWithdrawalRequest(
      tx,
      wallet.id,
      input,
      quote,
    );
    return {
      ...formatWithdrawalSummary(row),
      remainingBalance: quote.remainingBalance,
    };
  });
}

// ======================================================
// GET ALL USER WITHDRAWALS
// ======================================================

export async function getAllWithdrawalsService(
  userId: string,
  query: GetWithdrawalsQuery,
) {
  const [rows, [{ total }]] = await getUserWithdrawals(userId, query);
  const { page, limit } = query;
  return {
    data: rows.map(formatUserWithdrawalDetails),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// ======================================================
// GET WITHDRAWAL DETAILS
// ======================================================

export async function getWithdrawalDetailsService(
  userId: string,
  id: string,
) {
  const [row] = await getUserWithdrawalById(userId, id);
  if (!row) {
    throw new WithdrawalError(404, "Withdrawal not found");
  }
  return formatUserWithdrawalDetails(row);
}
