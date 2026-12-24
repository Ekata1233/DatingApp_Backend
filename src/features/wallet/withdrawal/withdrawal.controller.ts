import type { Request, Response } from "express";

import {
  createWithdrawalSchema,
  withdrawalPreviewSchema,
  getWithdrawalsQuerySchema,
  withdrawalIdSchema,
} from "./withdrawal.schema";

import {
  getWithdrawalConfigService,
  previewWithdrawalService,
  createWithdrawalService,
  getAllWithdrawalsService,
  getWithdrawalDetailsService,
} from "./withdrawal.service";

// ======================================================
// AUTHENTICATED WALLET REQUEST
// ======================================================

type AuthenticatedRequest = Request & { user: { id: string } };
function getAuthenticatedWithdrawalUserId(req: Request) {
  return (req as AuthenticatedRequest).user.id;
}

// ======================================================
// GET WITHDRAWAL CONFIG
// ======================================================

export const getWithdrawalConfigController = async (
  req: Request,
  res: Response,
) => {
  const userId = getAuthenticatedWithdrawalUserId(req);

  const result = await getWithdrawalConfigService(userId);

  return res.status(200).set("Cache-Control", "no-store").json({
    success: true,
    data: result,
  });
};

// ======================================================
// PREVIEW WITHDRAWAL
// ======================================================

export const previewWithdrawalController = async (
  req: Request,
  res: Response,
) => {
  const userId = getAuthenticatedWithdrawalUserId(req);
  const { amount } = withdrawalPreviewSchema.parse(req.body);

  const result = await previewWithdrawalService(userId, amount);

  return res.status(200).set("Cache-Control", "no-store").json({
    success: true,
    data: result,
  });
};

// ======================================================
// CREATE WITHDRAWAL REQUEST
// ======================================================

export const createWithdrawalController = async (
  req: Request,
  res: Response,
) => {
  const userId = getAuthenticatedWithdrawalUserId(req);
  const input = createWithdrawalSchema.parse(req.body);

  const result = await createWithdrawalService(userId, input);

  return res.status(200).set("Cache-Control", "no-store").json({
    success: true,
    data: result,
  });
};

// ======================================================
// GET ALL WITHDRAWALS
// ======================================================

export const getAllWithdrawalsController = async (
  req: Request,
  res: Response,
) => {
  const userId = getAuthenticatedWithdrawalUserId(req);
  const query = getWithdrawalsQuerySchema.parse(req.query);

  const result = await getAllWithdrawalsService(userId, query);

  return res
    .status(200)
    .set("Cache-Control", "no-store")
    .json({
      success: true,
      ...result,
    });
};

// ======================================================
// GET WITHDRAWAL DETAILS
// ======================================================

export const getWithdrawalDetailsController = async (
  req: Request,
  res: Response,
) => {
  const userId = getAuthenticatedWithdrawalUserId(req);
  const { withdrawalId } = withdrawalIdSchema.parse(req.params);

  const result = await getWithdrawalDetailsService(
    userId,
    withdrawalId,
  );

  return res.status(200).set("Cache-Control", "no-store").json({
    success: true,
    data: result,
  });
};
