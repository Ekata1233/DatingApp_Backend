import { Request, Response } from "express";
import { createUserReportValidation, reportIdSchema } from "./report.validation";
import { createUserReportService, getMyReportByIdService, getMyReportsService } from "./report.service";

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
