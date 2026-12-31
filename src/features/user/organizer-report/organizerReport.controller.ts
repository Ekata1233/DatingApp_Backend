import { Request, Response } from "express";
import { z } from "zod";
import { listQuery, reportBody, resolution, uuid } from "./organizerReport.validation";
import {
  createReportService,
  listReportsService,
  resolveReportService,
} from "./organizerReport.service";

const handleError = (error: any, res: Response) => {
  if (error instanceof z.ZodError) {
    return res.status(400).json({ success: false, message: error.issues[0].message });
  }
  if (error?.code === "P2010" && error.meta?.code === "42P01") {
    return res.status(503).json({ success: false, message: "Organizer report storage is not configured" });
  }
  console.error("Organizer report request failed", error?.code);
  return res.status(500).json({ success: false, message: "Organizer report request failed" });
};

export const createReportController = async (req: any, res: Response) => {
  try {
    const businessId = uuid.parse(req.params.businessId);
    const data = await createReportService(req.user.id, businessId, reportBody.parse(req.body));
    if (data === null) return res.status(404).json({ success: false, message: "Organizer not found" });
    if (!data) return res.status(409).json({ success: false, message: "You already have a pending report for this organizer" });
    return res.status(201).json({ success: true, message: "Organizer reported successfully", data });
  } catch (error) {
    return handleError(error, res);
  }
};

export const listReportsController = async (req: Request, res: Response) => {
  try {
    const data = await listReportsService(listQuery.parse(req.query));
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(error, res);
  }
};

export const resolveReportController = async (req: Request, res: Response) => {
  try {
    const { adminNote } = resolution.parse(req.body);
    const data = await resolveReportService(uuid.parse(req.params.reportId), adminNote);
    if (data === null) return res.status(409).json({ success: false, message: "Report already resolved" });
    if (!data) return res.status(404).json({ success: false, message: "Report not found" });
    return res.json({ success: true, message: "Organizer report resolved", data });
  } catch (error) {
    return handleError(error, res);
  }
};
