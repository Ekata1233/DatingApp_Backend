import { Router } from "express";

import authMiddleware from "../../../middleware/auth.middleware";

import { handleWithdrawalError } from "./withdrawal.helper";

import {
  getWithdrawalConfigController,
  previewWithdrawalController,
  createWithdrawalController,
  getAllWithdrawalsController,
  getWithdrawalDetailsController,
} from "./withdrawal.controller";

const router = Router();
router.use(authMiddleware);

// ======================================================
// USER WITHDRAWAL ROUTES
// ======================================================

router.get("/config", getWithdrawalConfigController);

router.post("/preview", previewWithdrawalController);

router.post("/create", createWithdrawalController);

router.get("/get-all", getAllWithdrawalsController);

router.get("/:withdrawalId/get", getWithdrawalDetailsController);

router.use(handleWithdrawalError);

export default router;
