import { randomUUID } from "crypto";

import imagekit from "../../../utils/imagekit";

import { validateImage } from "../../verification/government_id/government-id.storage";

import {
  WithdrawalError,
  decryptWithdrawalDestination,
} from "../../wallet/withdrawal/withdrawal.helper";

import type {
  AdminWithdrawalRecord,
  AdminWithdrawalAction,
} from "./withdrawal.types";

// ======================================================
// VALIDATE WITHDRAWAL STATUS AND PAYMENT
// ======================================================

export function validateWithdrawalTransition(
  row: AdminWithdrawalRecord,
  input: AdminWithdrawalAction,
) {
  const valid = {
    approve: ["PENDING"],
    process: ["APPROVED"],
    reject: ["PENDING", "APPROVED"],
    complete: ["PROCESSING"],
    reverse: ["PROCESSING", "FAILED"],
  };
  if (
    !valid[input.action].includes(row.status) ||
    row.reversalTransactionId ||
    row.paymentReferenceNumber ||
    row.paidAt ||
    row.paidAmount !== null
  ) {
    throw new WithdrawalError(409, "Invalid withdrawal transition");
  }
  if (
    input.action === "complete" &&
    (!row.netAmount.eq(input.paidAmount) ||
      input.paidAt < (row.approvedAt ?? row.createdAt))
  ) {
    throw new WithdrawalError(400, "Invalid payment amount or time");
  }
}

// ======================================================
// UPLOAD PRIVATE PAYMENT PROOF
// ======================================================

export async function uploadWithdrawalPaymentProof(buffer?: Buffer) {
  if (!buffer) {
    throw new WithdrawalError(400, "Payment screenshot required");
  }
  let extension;
  try {
    extension = validateImage(buffer) === "image/png" ? "png" : "jpg";
  } catch {
    throw new WithdrawalError(400, "Expected a PNG or JPEG up to 5 MB");
  }
  const proof = await imagekit.upload({
    file: buffer,
    folder: "/withdrawal-proof",
    fileName: randomUUID() + "." + extension,
    isPrivateFile: true,
  });
  if (!proof.filePath || !proof.fileId) {
    throw new WithdrawalError(502, "Payment proof upload failed");
  }
  return proof;
}

// ======================================================
// FORMAT ADMIN WITHDRAWAL DETAILS
// ======================================================

export function formatAdminWithdrawalDetails(
  row: AdminWithdrawalRecord,
) {
  const { idempotencyKey, paymentScreenshotUrl, ...rest } = row;
  return {
    ...rest,
    ...decryptWithdrawalDestination(row),
    paymentScreenshotUrl: paymentScreenshotUrl
      ? imagekit.url({
          path: paymentScreenshotUrl,
          signed: true,
          expireSeconds: 120,
        })
      : null,
  };
}
