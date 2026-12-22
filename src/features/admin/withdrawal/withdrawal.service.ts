import imagekit from "../../../utils/imagekit";

import { formatWithdrawalSummary } from "../../wallet/withdrawal/withdrawal.helper";

import {
  createWithdrawalWalletTransaction,
  runWithdrawalTransaction,
} from "../../wallet/withdrawal/withdrawal.repository";

import { withdrawalStatusSchema } from "../../wallet/withdrawal/withdrawal.schema";

import {
  formatAdminWithdrawalDetails,
  validateWithdrawalTransition,
  uploadWithdrawalPaymentProof,
} from "./withdrawal.helper";

import {
  getAdminWithdrawals,
  getAdminWithdrawalById,
  updateAdminWithdrawalStatus,
} from "./withdrawal.repository";

import type {
  AdminWithdrawalAction,
  GetAdminWithdrawalsQuery,
} from "./withdrawal.types";

// ======================================================
// GET ALL ADMIN WITHDRAWALS AND STATUS COUNTS
// ======================================================

export async function getAllAdminWithdrawalsService(
  query: GetAdminWithdrawalsQuery,
) {
  const [rows, groups] = await getAdminWithdrawals(query);
  const statusCounts = Object.fromEntries(
    withdrawalStatusSchema.options.map((key) => [key, 0]),
  );
  for (const group of groups) {
    statusCounts[group.status] = group.count;
  }
  const { page, limit } = query;
  const total = query.status
    ? statusCounts[query.status]
    : groups.reduce((sum, g) => sum + g.count, 0);
  return {
    statusCounts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    data: rows.map((row) => ({
      ...formatWithdrawalSummary(row),
      user: row.user,
    })),
  };
}

// ======================================================
// GET ADMIN WITHDRAWAL DETAILS
// ======================================================

export async function getAdminWithdrawalDetailsService(id: string) {
  const withdrawal = await getAdminWithdrawalById(id);

  return formatAdminWithdrawalDetails(withdrawal);
}

// ======================================================
// UPDATE ADMIN WITHDRAWAL STATUS
// ======================================================

export async function updateAdminWithdrawalStatusService(
  id: string,
  input: AdminWithdrawalAction,
  screenshot?: Buffer,
) {
  // Upload outside the transaction, then recheck under the row lock.
  let proof;
  if (input.action === "complete") {
    const withdrawal = await getAdminWithdrawalById(id);
    validateWithdrawalTransition(withdrawal, input);
    proof = await uploadWithdrawalPaymentProof(screenshot);
  }
  const paymentProofPath = proof?.filePath;
  try {
    return await runWithdrawalTransaction(async (tx) => {
      const row = await getAdminWithdrawalById(id, tx);
      validateWithdrawalTransition(row, input);

      // Only rejection and confirmed failure restore the original debit.
      const refund =
        input.action === "reject" || input.action === "reverse"
          ? await createWithdrawalWalletTransaction(
              tx,
              row.walletId,
              row.amount,
              row.id,
              "REFUND",
            )
          : null;
      await updateAdminWithdrawalStatus(
        tx,
        row,
        input,
        refund?.id,
        paymentProofPath,
      );
      const updatedWithdrawal = await getAdminWithdrawalById(id, tx);
      return formatWithdrawalSummary(updatedWithdrawal);
    });
  } catch (error) {
    if (proof) {
      const file = proof;
      // A connection loss during commit can leave the outcome uncertain.
      try {
        const current = await getAdminWithdrawalById(id);
        if (current.paymentScreenshotUrl !== paymentProofPath) {
          await imagekit.deleteFile(file.fileId);
        }
      } catch {
        // Preserve the original failure when proof cleanup cannot be verified.
      }
    }
    throw error;
  }
}
