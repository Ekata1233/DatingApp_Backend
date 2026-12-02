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

// ==========================================
// GET ALL REPORTS
// ==========================================

export const getAllAdminEventReportsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      // STEP 1 - Validate query

      const query =
        getAllAdminEventReportsSchema.parse(
          req.query,
        );

      // STEP 2 - Fetch reports

      const data =
        await getAllAdminEventReportsService(
          query,
        );

      // STEP 3 - Return response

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
      // STEP 1 - Validate report ID

      const reportId =
        z.string().uuid().parse(
          req.params.reportId,
        );

      // STEP 2 - Fetch report

      const data =
        await getAdminEventReportByIdService(
          reportId,
        );

      // STEP 3 - Return response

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
      // STEP 1 - Validate report ID

      const reportId =
        z.string().uuid().parse(
          req.params.reportId,
        );

      // STEP 2 - Validate request body

      const input =
        reviewEventReportSchema.parse(
          req.body,
        );

      // STEP 3 - Review report

      const data =
        await reviewEventReportService(
          reportId,
          input,
        );

      // STEP 4 - Return response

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