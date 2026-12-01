import { Router } from "express";

import {
  adminAuthMiddleware,
} from "../../../middlewares/adminAuth.middleware";

import {
  getAllAdminEventReportsController,
  getAdminEventReportByIdController,
  reviewEventReportController,
} from "./adminEventReport.controller";

const router = Router();

// Protect all report management APIs

router.use(adminAuthMiddleware);

// Get all reports

router.get(
  "/get-all",

  getAllAdminEventReportsController,
);

// Get single report

router.get(
  "/:reportId/get",

  getAdminEventReportByIdController,
);

// Review report

router.patch(
  "/:reportId/review",

  reviewEventReportController,
);

export default router;