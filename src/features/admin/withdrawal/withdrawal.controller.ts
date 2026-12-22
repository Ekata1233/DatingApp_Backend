import type { Request, Response } from "express";

import { withdrawalIdSchema } from "../../wallet/withdrawal/withdrawal.schema";

import {
  adminWithdrawalActionSchema,
  getAllAdminWithdrawalsQuerySchema,
} from "./withdrawal.schema";

import {
  getAllAdminWithdrawalsService,
  getAdminWithdrawalDetailsService,
  updateAdminWithdrawalStatusService,
} from "./withdrawal.service";

import type { AdminWithdrawalAction } from "./withdrawal.types";

// ======================================================
// GET ALL ADMIN WITHDRAWALS
// ======================================================

export const getAllAdminWithdrawalsController = async (
  req: Request,
  res: Response,
) => {
  const query = getAllAdminWithdrawalsQuerySchema.parse(req.query);

  const result = await getAllAdminWithdrawalsService(query);

  return res.set("Cache-Control", "no-store").status(200).json({
    success: true,
    ...result,
  });
};

// ======================================================
// GET ADMIN WITHDRAWAL DETAILS
// ======================================================

export const getAdminWithdrawalDetailsController = async (
  req: Request,
  res: Response,
) => {
  const { withdrawalId } = withdrawalIdSchema.parse(req.params);

  const data = await getAdminWithdrawalDetailsService(withdrawalId);

  return res.set("Cache-Control", "no-store").status(200).json({
    success: true,
    data,
  });
};

// ======================================================
// VALIDATE AND APPLY ADMIN WITHDRAWAL ACTIONS
// ======================================================

const buildWithdrawalActionController = (
  action: AdminWithdrawalAction["action"],
) => {
  return async (req: Request, res: Response) => {
    const { withdrawalId } = withdrawalIdSchema.parse(req.params);
    const input = adminWithdrawalActionSchema.parse({
      ...req.body,
      action,
    });

    const file = req.files?.paymentScreenshot;
    const screenshot =
      file && !Array.isArray(file) && !file.truncated
        ? file.data
        : undefined;

    const data = await updateAdminWithdrawalStatusService(
      withdrawalId,
      input,
      screenshot,
    );

    return res.set("Cache-Control", "no-store").status(200).json({
      success: true,
      data,
    });
  };
};

// ======================================================
// ADMIN APPROVE WITHDRAWAL
// ======================================================

export const approveWithdrawalController =
  buildWithdrawalActionController("approve");

// ======================================================
// ADMIN REJECT WITHDRAWAL
// ======================================================

export const rejectWithdrawalController =
  buildWithdrawalActionController("reject");

// ======================================================
// ADMIN PROCESS WITHDRAWAL
// ======================================================

export const processWithdrawalController =
  buildWithdrawalActionController("process");

// ======================================================
// ADMIN COMPLETE WITHDRAWAL
// ======================================================

export const completeWithdrawalController =
  buildWithdrawalActionController("complete");

// ======================================================
// ADMIN REVERSE WITHDRAWAL
// ======================================================

export const reverseWithdrawalController =
  buildWithdrawalActionController("reverse");
