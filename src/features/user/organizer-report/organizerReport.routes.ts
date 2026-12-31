import { Router } from "express";
import authMiddleware from "../../../middleware/auth.middleware";
import {
  createReportController,
  listReportsController,
  resolveReportController,
} from "./organizerReport.controller";

const router = Router();

router.post("/user/organizers/:businessId/report",
  authMiddleware,
  createReportController
);

router.get("/admin/organizer-reports",
  listReportsController
);

router.patch("/admin/organizer-reports/:reportId/resolve",
  resolveReportController
);

export default router;
