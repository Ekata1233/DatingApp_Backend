import { Prisma } from "@prisma/client";
import imagekit from "../../../utils/imagekit";
import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

import { decryptText, encryptText } from "../../../utils/encryption";

import type {
  CreateWithdrawalInput,
  WithdrawalRecord,
} from "./withdrawal.types";

// ======================================================
// WITHDRAWAL ERRORS
// ======================================================

export class WithdrawalError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const handleWithdrawalError: ErrorRequestHandler = (
  error,
  _req,
  res,
  _next,
) => {
  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: "Invalid withdrawal input",
      fields: error.issues.map((issue) => issue.path.join(".")),
    });
    return;
  }
  if (error instanceof WithdrawalError) {
    res
      .status(error.status)
      .json({ success: false, message: error.message });
    return;
  }
  const duplicate =
    error?.code === "P2002" || error?.meta?.code === "23505";
  res.status(duplicate ? 409 : 500).json({
    success: false,
    message: duplicate
      ? "Duplicate withdrawal or payment reference"
      : "Withdrawal operation failed",
  });
};

// ======================================================
// CALCULATE WITHDRAWAL AMOUNTS
// ======================================================

export const WITHDRAWAL_SERVICE_CHARGE_PERCENT = new Prisma.Decimal(25);
export function calculateWithdrawalAmounts(
  amount: Prisma.Decimal,
  balance: Prisma.Decimal,
) {
  if (amount.gt(balance)) {
    throw new WithdrawalError(400, "Insufficient wallet balance");
  }
  const serviceChargeAmount = amount
    .mul(WITHDRAWAL_SERVICE_CHARGE_PERCENT)
    .div(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return {
    amount,
    serviceChargePercent: WITHDRAWAL_SERVICE_CHARGE_PERCENT,
    serviceChargeAmount,
    netAmount: amount.minus(serviceChargeAmount),
    remainingBalance: balance.minus(amount),
    currency: "INR",
  };
}

// ======================================================
// PROTECT PAYMENT DETAILS
// ======================================================

export function encryptWithdrawalDestination(
  input: CreateWithdrawalInput,
) {
  return input.method === "UPI"
    ? {
        upiId: encryptText(input.upiId),
        accountNumber: null,
        accountHolderName: null,
        bankName: null,
        ifscCode: null,
      }
    : {
        upiId: null,
        accountNumber: encryptText(input.accountNumber),
        accountHolderName: encryptText(input.accountHolderName),
        bankName: encryptText(input.bankName),
        ifscCode: encryptText(input.ifscCode),
      };
}

export function decryptWithdrawalDestination(row: WithdrawalRecord) {
  return row.method === "UPI"
    ? { upiId: decryptText(row.upiId!) }
    : {
        accountNumber: decryptText(row.accountNumber!),
        accountHolderName: decryptText(row.accountHolderName!),
        bankName: decryptText(row.bankName!),
        ifscCode: decryptText(row.ifscCode!),
      };
}

// ======================================================
// MASK USER WITHDRAWAL DETAILS
// ======================================================

export function formatWithdrawalSummary(row: WithdrawalRecord) {
  const {
    id,
    withdrawalNumber,
    amount,
    serviceChargePercent,
    serviceChargeAmount,
    netAmount,
    currency,
    method,
    status,
    createdAt,
    updatedAt,
    paidAt,
    rejectionReason,
  } = row;
  const masked = row.upiId
    ? { upiId: "***@" + decryptText(row.upiId).split("@")[1] }
    : {
        accountNumber:
          "****" + decryptText(row.accountNumber!).slice(-4),
      };
  return {
    id,
    withdrawalNumber,
    amount,
    serviceChargePercent,
    serviceChargeAmount,
    netAmount,
    currency,
    method,
    status,
    createdAt,
    updatedAt,
    paidAt,
    rejectionReason,
    ...masked,
  };
}

// ======================================================
// PAYMENT DETAILS FOR USER WITHDRAWAL HISTORY AND DETAILS
// ======================================================

export function formatUserWithdrawalDetails(row: WithdrawalRecord) {
  const isProcessed = row.status === "PROCESSED";
  const paymentScreenshotUrl =
    isProcessed && row.paymentScreenshotUrl
      ? imagekit.url({
          path: row.paymentScreenshotUrl,
          signed: true,
          expireSeconds: 120,
        })
      : null;

  return {
    ...formatWithdrawalSummary(row),
    paidAmount: isProcessed ? row.paidAmount : null,
    paymentReferenceNumber: isProcessed
      ? row.paymentReferenceNumber
      : null,
    paymentScreenshotUrl,
    paymentRemarks: isProcessed ? row.paymentRemarks : null,
  };
}
