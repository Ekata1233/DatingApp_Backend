import type { Prisma } from "@prisma/client";
import type { z } from "zod";

import type {
  createWithdrawalSchema,
  getWithdrawalsQuerySchema,
  withdrawalStatusSchema,
} from "./withdrawal.schema";

// ======================================================
// WITHDRAWAL REQUEST TYPES
// ======================================================

export type CreateWithdrawalInput = z.infer<
  typeof createWithdrawalSchema
>;
export type GetWithdrawalsQuery = z.infer<
  typeof getWithdrawalsQuerySchema
>;
export type WithdrawalStatus = z.infer<typeof withdrawalStatusSchema>;

// ======================================================
// WITHDRAWAL DATABASE RECORD
// ======================================================

export interface WithdrawalRecord {
  id: string;
  walletId: string;
  withdrawalNumber: string;
  amount: Prisma.Decimal;
  serviceChargePercent: Prisma.Decimal;
  serviceChargeAmount: Prisma.Decimal;
  netAmount: Prisma.Decimal;
  currency: string;
  method: CreateWithdrawalInput["method"];
  status: WithdrawalStatus;
  accountNumber: string | null;
  accountHolderName: string | null;
  bankName: string | null;
  ifscCode: string | null;
  upiId: string | null;
  debitTransactionId: string;
  reversalTransactionId: string | null;
  paymentScreenshotUrl: string | null;
  paymentReferenceNumber: string | null;
  paymentRemarks: string | null;
  paidBy: string | null;
  paidAt: Date | null;
  paidAmount: Prisma.Decimal | null;
  approvedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  idempotencyKey: string;
}
