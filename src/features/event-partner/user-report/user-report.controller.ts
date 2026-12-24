import type { NextFunction, Response } from "express";
import { ZodError } from "zod";
import type { PartnerRequest } from "../../../types/partnerAuth.types";
import { AppError } from "../../rose/AppError";
import { reportFiltersSchema, sendUserReportSchema } from "./user-report.validation";
import { listOrganizerReports, sendUserReportService } from "./user-report.service";

export const sendUserReportController = async (
  req: PartnerRequest,
  res: Response
) => {
  try {
    const partner = req.partner;
    if (!partner?.businessId || !partner.role) {
      throw new AppError(403, "Partner access required");
    }

    const payload = sendUserReportSchema.parse(req.body);
    if (Object.keys(req.files ?? {}).some(key => key !== "mediaUrls" && key !== "media")) {
      throw new AppError(400, "Use the mediaUrls file field for evidence");
    }

    const media = [req.files?.mediaUrls ?? [], req.files?.media ?? []].flat();
    const result = await sendUserReportService(
      {
        id: partner.id,
        role: partner.role,
        businessId: partner.businessId,
        hostId: partner.hostId,
      },
      payload,
      media,
    );

    return res.status(201).json({
      success: true,
      message: "Incident report submitted",
      data: result,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.warn("[Incident report] Validation failed", error.issues.map(({ path, code }) => ({ path, code })));
      return res.status(400).json({
        success: false,
        message: "Invalid incident",
        errors: error.issues,
      });
    }

    const known = error instanceof AppError;
    if (known && error.statusCode < 500) {
      console.warn("[Incident report] Submission rejected", error.statusCode, error.message);
    } else if (!known || error.statusCode !== 503) {
      const failure = error as { code?: string; message?: string; stack?: string };
      console.error("[Incident report] Submission failed", {
        code: failure?.code,
        message: failure?.message ?? String(error),
        stack: failure?.stack,
      });
    }
    return res.status(known ? error.statusCode : 500).json({
      success: false,
      message: known ? error.message : "Could not submit incident report",
    });
  }
};

export async function listOrganizerReportsController(req: PartnerRequest, res: Response, next: NextFunction) {
  const partner = req.partner;
  if (!partner?.id || !partner.businessId || partner.role !== "ORGANIZER") {
    return res.status(403).json({ success: false, message: "Organizer access required" });
  }
  const filters = reportFiltersSchema.safeParse(req.query);
  if (!filters.success) return res.status(400).json({ success: false, errors: filters.error.issues });
  try {
    const result = await listOrganizerReports(partner.id, partner.businessId, filters.data);
    return res.set("Cache-Control", "no-store").json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}
