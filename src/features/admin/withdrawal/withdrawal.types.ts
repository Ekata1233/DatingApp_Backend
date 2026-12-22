import type { z } from "zod";

import type {
  adminWithdrawalActionSchema,
  getAllAdminWithdrawalsQuerySchema,
} from "./withdrawal.schema";

import type { WithdrawalRecord } from "../../wallet/withdrawal/withdrawal.types";

// ======================================================
// ADMIN WITHDRAWAL INPUTS
// ======================================================

export type AdminWithdrawalAction = z.infer<
  typeof adminWithdrawalActionSchema
>;
export type GetAdminWithdrawalsQuery = z.infer<
  typeof getAllAdminWithdrawalsQuerySchema
>;

// ======================================================
// ADMIN WITHDRAWAL WITH USER DETAILS
// ======================================================

export type AdminWithdrawalRecord = WithdrawalRecord & {
  user: { id: string; full_name: string | null; email: string | null };
};
