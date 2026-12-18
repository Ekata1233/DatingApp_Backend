import { Router } from "express";
import { getReport, listReports, listReportedUsers, reporterSummary, review } from "./adminReport.controller";

const router = Router();
router.get("/user/:userId/reported-users", listReportedUsers);
router.get("/user/:userId/summary", reporterSummary);
router.get("/user/:userId", listReports);
router.get("/", listReports);
router.get("/:reportId", getReport);
router.patch("/:reportId/review", review);
export default router;
