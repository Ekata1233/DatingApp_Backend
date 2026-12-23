import type { Response } from "express";
import { ZodError } from "zod";
import type { PartnerRequest } from "../../../types/partnerAuth.types";
import { AppError } from "../../rose/AppError";
import { sendUserReportSchema } from "./user-report.validation";
import { sendUserReportService } from "./user-report.service";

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
    if (Object.keys(req.files ?? {}).some(key => key !== "media")) {
      throw new AppError(400, "Use the media field for evidence");
    }

    const media = req.files?.media;
    const result = await sendUserReportService(
      {
        id: partner.id,
        role: partner.role,
        businessId: partner.businessId,
        hostId: partner.hostId,
      },
      payload,
      media ? [media].flat() : [],
    );

    return res.status(201).json({
      success: true,
      message: "Incident report submitted",
      data: result,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: "Invalid incident",
        errors: error.issues,
      });
    }

    const known = error instanceof AppError;
    if (!known) console.error("[Incident report] Submission failed");
    return res.status(known ? error.statusCode : 500).json({
      success: false,
      message: known ? error.message : "Could not submit incident report",
    });
  }
};
