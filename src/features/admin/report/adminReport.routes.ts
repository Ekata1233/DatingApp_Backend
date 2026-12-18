import { Router } from "express";
import { getReport, listReports, review } from "./adminReport.controller";

const router = Router();
router.get("/", listReports);
router.get("/:reportId", getReport);
router.patch("/:reportId/review", review);
export default router;
