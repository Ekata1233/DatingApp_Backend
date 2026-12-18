import { Request, Response } from "express";
import { reportIdSchema } from "../../user/report/report.validation";
import { reportQuery, reviewReport } from "./adminReport.validation";
import { getAdminReportByIdService, getAllUserReportsService, reviewReportService } from "./adminReport.service";

export async function listReports(req: Request, res: Response) {
  const result = await getAllUserReportsService(reportQuery.parse(req.query));
  res.json({ success: true, message: "Reports fetched successfully", ...result });
}

export async function getReport(req: Request, res: Response) {
  const data = await getAdminReportByIdService(reportIdSchema.parse(req.params.reportId));
  res.json({ success: true, message: "Report fetched successfully", data });
}

export async function review(req: Request, res: Response) {
  const data = await reviewReportService(
    reportIdSchema.parse(req.params.reportId), reviewReport.parse(req.body),
  );
  res.json({ success: true, message: "Report reviewed successfully", data });
}
