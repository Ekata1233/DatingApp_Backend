import { Router } from "express";
import { partnerAuthMiddleware } from "../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../middleware/partnerRole.middleware";
import type { PartnerRequest } from "../../../types/partnerAuth.types";
import { listOrganizerReportsController, sendUserReportController } from "./user-report.controller";

const router = Router();
const organizer = requirePartnerRole("ORGANIZER");
const host = requirePartnerRole("HOST");

router.get("/user-report", partnerAuthMiddleware, organizer, listOrganizerReportsController);

router.post(
  "/user-report",
  partnerAuthMiddleware,
  (req: PartnerRequest, res, next) =>
    req.partner?.role === "HOST" ? host(req, res, next) : organizer(req, res, next),
  sendUserReportController,
);

export default router;
