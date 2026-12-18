import { Request, Response } from "express";
import { receivedQuery, reportIdSchema } from "../../user/report/report.validation";
import { reportQuery, reviewReport } from "./adminReport.validation";
import { getAdminReportByIdService, getAllUserReportsService, getReporterSummary, getReportedUsers, reviewReportService } from "./adminReport.service";

export async function listReportedUsers(req: Request, res: Response) {
  const { page, limit } = receivedQuery.parse(req.query);
  const result = await getReportedUsers(reportIdSchema.parse(req.params.userId), page, limit);
  res.json({ success: true, ...result });
}

export async function reporterSummary(req: Request, res: Response) {
  const reportedId = reportIdSchema.parse(req.params.userId);
  const data = await getReporterSummary(reportedId);
  res.json({ success: true, data });
}

export async function listReports(req: Request, res: Response) {
  const query = reportQuery.parse(req.query);
  if (req.params.userId) query.reportedId = reportIdSchema.parse(req.params.userId);
  const result = await getAllUserReportsService(query);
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
