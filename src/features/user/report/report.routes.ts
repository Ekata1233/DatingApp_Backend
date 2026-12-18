import { Router } from "express";
import authMiddleware from "../../../middleware/auth.middleware";
import adminReports from "../../admin/report/adminReport.routes";
import { receivedReports, createUserReportController, getMyReportByIdController, getMyReportsController } from "./report.controller";
import { reportErrorHandler } from "./report.shared";

const userReports = Router();
userReports.post("/", authMiddleware, createUserReportController);
userReports.get("/my", authMiddleware, getMyReportsController);
userReports.get("/received/:userId", authMiddleware, receivedReports);
userReports.get("/:reportId", authMiddleware, getMyReportByIdController);

// The central router mounts this same module under both /user and /admin.
const router = Router();
router.use("/reports", (req, res, next) => {
  const routes = req.baseUrl.toLowerCase().endsWith("/admin/reports") ? adminReports : userReports;
  return routes(req, res, next);
});
router.use("/reports", reportErrorHandler);
export default router;
