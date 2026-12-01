import {
  Request,
  Response,
} from "express";

import { Prisma } from "@prisma/client";

import { ZodError } from "zod";

import {
  createEventReportSchema,
  getMyEventReportsSchema,
  reportEventIdSchema,
  reportIdSchema,
} from "./eventReport.validation";

import {
  getEventReportReasonsService,
  createEventReportService,
  getMyEventReportsService,
  getMyEventReportByIdService,
} from "./eventReport.service";

import {
  EventReportError,
} from "./eventReport.types";

// ==========================================
// AUTHENTICATED REQUEST
// ==========================================

type AuthenticatedRequest = Request & {
  user?: {
    id?: string;
    userId?: string;
  };
};

const getAuthenticatedUserId = (
  req: Request,
): string => {
  const user =
    (req as AuthenticatedRequest).user;

  const userId =
    user?.userId ?? user?.id;

  if (!userId) {
    throw new EventReportError(
      "Authentication required",
      401,
    );
  }

  return userId;
};

// ==========================================
// ERROR HANDLER
// ==========================================

export const handleEventReportError = (
  error: unknown,
  res: Response,
) => {
  if (error instanceof ZodError) {
    return res.status(400).json({
      success: false,

      message: "Validation failed",

      errors: error.issues.map((issue) => ({
        field: issue.path.join("."),

        message: issue.message,
      })),
    });
  }

  if (error instanceof EventReportError) {
    return res.status(error.statusCode).json({
      success: false,

      message: error.message,
    });
  }

  if (
    error instanceof
    Prisma.PrismaClientKnownRequestError
  ) {
    if (
      ["P2002", "P2003", "P2034"].includes(
        error.code,
      )
    ) {
      return res.status(409).json({
        success: false,

        message:
          "Report conflict. Please try again",
      });
    }

    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,

        message: "Report not found",
      });
    }
  }

  console.error(
    "[EVENT REPORT] Error:",
    error,
  );

  return res.status(500).json({
    success: false,

    message: "Internal server error",
  });
};

// ==========================================
// GET REPORT REASONS
// ==========================================

export const getEventReportReasonsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const data =
        getEventReportReasonsService();

      return res.status(200).json({
        success: true,

        message:
          "Report reasons fetched successfully",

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
// CREATE REPORT
// ==========================================

export const createEventReportController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const userId =
        getAuthenticatedUserId(req);

      const eventId =
        reportEventIdSchema.parse(
          req.params.eventId,
        );

      const input =
        createEventReportSchema.parse(
          req.body,
        );

      const data =
        await createEventReportService(
          userId,
          eventId,
          input,
        );

      return res.status(201).json({
        success: true,

        message:
          "Event reported successfully",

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
// GET MY REPORTS
// ==========================================

export const getMyEventReportsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const userId =
        getAuthenticatedUserId(req);

      const query =
        getMyEventReportsSchema.parse(
          req.query,
        );

      const data =
        await getMyEventReportsService(
          userId,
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

export const getMyEventReportByIdController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const userId =
        getAuthenticatedUserId(req);

      const reportId =
        reportIdSchema.parse(
          req.params.reportId,
        );

      const data =
        await getMyEventReportByIdService(
          userId,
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