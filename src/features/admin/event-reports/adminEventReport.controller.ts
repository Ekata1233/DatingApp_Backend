import {
  Request,
  Response,
} from "express";

import { z } from "zod";

import {
  getAllAdminEventReportsSchema,
  reviewEventReportSchema,
} from "./adminEventReport.validation";

import {
  getAllAdminEventReportsService,
  getAdminEventReportByIdService,
  reviewEventReportService,
} from "./adminEventReport.service";

import {
  handleEventReportError,
} from "../../user/event-reports/eventReport.controller";

import {
  EventReportError,
} from "../../user/event-reports/eventReport.types";

// ==========================================
// ADMIN REQUEST
// ==========================================

type AdminRequest = Request & {
  admin?: {
    id?: string;
    adminId?: string;
  };
};

const getAdminId = (
  req: Request,
): string => {
  const admin = (req as AdminRequest).admin;

  const adminId =
    admin?.adminId ?? admin?.id;

  if (!adminId) {
    throw new EventReportError(
      "Admin authentication required",
      401,
    );
  }

  return z.string().uuid().parse(adminId);
};

// ==========================================
// GET ALL REPORTS
// ==========================================

export const getAllAdminEventReportsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      getAdminId(req);

      const query =
        getAllAdminEventReportsSchema.parse(
          req.query,
        );

      const data =
        await getAllAdminEventReportsService(
          query,
        );

      return res.status(200).json({
        success: true,

        message:
          "Event reports fetched successfully",

        data,
      });
    } catch (error) {
      return handleEventReportError(
        error,
        res,
      );
    }
  };

// ==========================================
// GET SINGLE REPORT
// ==========================================

export const getAdminEventReportByIdController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      getAdminId(req);

      const reportId =
        z.string().uuid().parse(
          req.params.reportId,
        );

      const data =
        await getAdminEventReportByIdService(
          reportId,
        );

      return res.status(200).json({
        success: true,

        message:
          "Event report fetched successfully",

        data,
      });
    } catch (error) {
      return handleEventReportError(
        error,
        res,
      );
    }
  };

// ==========================================
// REVIEW REPORT
// ==========================================

export const reviewEventReportController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const adminId = getAdminId(req);

      const reportId =
        z.string().uuid().parse(
          req.params.reportId,
        );

      const input =
        reviewEventReportSchema.parse(
          req.body,
        );

      const data =
        await reviewEventReportService(
          adminId,
          reportId,
          input,
        );

      return res.status(200).json({
        success: true,

        message:
          "Event report review saved successfully",

        data,
      });
    } catch (error) {
      return handleEventReportError(
        error,
        res,
      );
    }
  };