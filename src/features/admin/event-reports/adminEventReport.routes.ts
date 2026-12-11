import { Router } from "express";

import {
  getAllAdminEventReportsController,
  getAdminEventReportByIdController,
  reviewEventReportController,
} from "./adminEventReport.controller";

const router = Router();

// ==========================================
// GET ALL EVENT REPORTS
// ==========================================

router.get(
  "/event-reports/get-all",
  getAllAdminEventReportsController,
);

// ==========================================
// GET SINGLE EVENT REPORT
// ==========================================

router.get(
  "/event-reports/:reportId/get",
  getAdminEventReportByIdController,
);

// ==========================================
// REVIEW EVENT REPORT
// ==========================================

router.patch(
  "/event-reports/:reportId/review",
  reviewEventReportController,
);

export default router;