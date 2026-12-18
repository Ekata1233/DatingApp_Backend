import { Request, Response } from "express";
import { ReportError } from "./report.shared";
import { receivedQuery, createUserReportValidation, reportIdSchema } from "./report.validation";
import { getReceivedReportsService, createUserReportService, getMyReportByIdService, getMyReportsService } from "./report.service";

function userId(req: Request) {
  return (req as Request & { user: { id: string } }).user.id;
}

export async function createUserReportController(req: Request, res: Response) {
  const data = await createUserReportService(userId(req), createUserReportValidation.parse(req.body));
  res.status(201).json({ success: true, message: "User reported successfully", data });
}

export async function getMyReportsController(req: Request, res: Response) {
  const data = await getMyReportsService(userId(req));
  res.json({ success: true, message: "Your reports fetched successfully", count: data.length, data });
}

export async function getMyReportByIdController(req: Request, res: Response) {
  const data = await getMyReportByIdService(userId(req), reportIdSchema.parse(req.params.reportId));
  res.json({ success: true, message: "Report fetched successfully", data });
}

export async function receivedReports(req: Request, res: Response) {
  const reportedId = reportIdSchema.parse(req.params.userId).toLowerCase();
  if (reportedId !== userId(req).toLowerCase()) {
    throw new ReportError(403, "You can only view reports about yourself");
  }
  const { page, limit } = receivedQuery.parse(req.query);
  const result = await getReceivedReportsService(reportedId, page, limit);
  res.json({ success: true, ...result });
}
