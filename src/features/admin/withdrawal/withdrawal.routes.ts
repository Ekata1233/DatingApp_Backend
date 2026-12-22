import { Router } from "express";

import { handleWithdrawalError } from "../../wallet/withdrawal/withdrawal.helper";

import {
  getAllAdminWithdrawalsController,
  getAdminWithdrawalDetailsController,
  approveWithdrawalController,
  rejectWithdrawalController,
  processWithdrawalController,
  completeWithdrawalController,
  reverseWithdrawalController,
} from "./withdrawal.controller";

const router = Router();

// ======================================================
// ADMIN WITHDRAWAL ROUTES
// ======================================================

router.get("/get-all", getAllAdminWithdrawalsController);

router.get("/:withdrawalId/get", getAdminWithdrawalDetailsController);

router.patch("/:withdrawalId/approve", approveWithdrawalController);

router.patch("/:withdrawalId/reject", rejectWithdrawalController);

router.patch("/:withdrawalId/process", processWithdrawalController);

router.patch("/:withdrawalId/complete", completeWithdrawalController);

router.patch("/:withdrawalId/reverse", reverseWithdrawalController);

router.use(handleWithdrawalError);

export default router;
