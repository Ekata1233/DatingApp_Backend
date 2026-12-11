import { Router } from "express";



import {
  getEventReportReasonsController,
  createEventReportController,
  getMyEventReportsController,
  getMyEventReportByIdController,
} from "./eventReport.controller";
import authMiddleware from "../../../middleware/auth.middleware";

const router = Router();

// Get report reasons

router.get(
  "/reports/reasons",

  getEventReportReasonsController,
);

// Report event

router.post(
  "/events/:eventId/report",

  authMiddleware,

  createEventReportController,
);

// Get my reports

router.get(
  "/reports/my-reports",

  authMiddleware,

  getMyEventReportsController,
);

// Get single report

router.get(
  "/reports/:reportId/get",

  authMiddleware,

  getMyEventReportByIdController,
);

export default router;