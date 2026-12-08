import type {
  Request,
  Response,
} from "express";

import { Prisma } from "@prisma/client";

import { ZodError } from "zod";

import {
  getAllOrganizersQuerySchema,
  organizerBusinessIdSchema,
} from "./organizer.validation";

import {
  OrganizerServiceError,
} from "./organizer.types";

import {
  getAllOrganizersService,
  getOrganizerDetailsService,
} from "./organizer.service";

// ==========================================
// COMMON ERROR HANDLER
// ==========================================

const handleOrganizerError = (
  error: unknown,
  res: Response,
) => {
  console.error(
    "[ADMIN ORGANIZER] Error:",
    error,
  );

  // ========================================
  // ZOD VALIDATION ERROR
  // ========================================

  if (error instanceof ZodError) {
    const errors: Record<string, string[]> =
      {};

    error.issues.forEach((issue) => {
      const field =
        issue.path.join(".") || "request";

      if (!errors[field]) {
        errors[field] = [];
      }

      errors[field].push(issue.message);
    });

    return res.status(400).json({
      success: false,

      message: "Validation failed",

      errors,
    });
  }

  // ========================================
  // CUSTOM SERVICE ERROR
  // ========================================

  if (
    error instanceof OrganizerServiceError
  ) {
    return res
      .status(error.statusCode)
      .json({
        success: false,

        message: error.message,
      });
  }

  // ========================================
  // PRISMA ERRORS
  // ========================================

  if (
    error instanceof
    Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,

        message:
          "Organizer business not found",
      });
    }

    if (error.code === "P2034") {
      return res.status(409).json({
        success: false,

        message:
          "Unable to fetch organizer details. Please try again.",
      });
    }
  }

  // ========================================
  // INTERNAL SERVER ERROR
  // ========================================

  return res.status(500).json({
    success: false,

    message: "Internal server error",
  });
};

// ==========================================
// API 1 - GET ALL ORGANIZERS
// ==========================================

export const getAllOrganizersController =
  async (req: Request, res: Response) => {
    const startTime = Date.now();

    console.log(
      "\n[ADMIN ORGANIZER LIST] Request received",
    );

    try {
      // Validate query

      const query =
        getAllOrganizersQuerySchema.parse(
          req.query,
        );

      console.log(
        "[ADMIN ORGANIZER LIST] Filters:",
        query,
      );

      // Fetch organizers

      const data =
        await getAllOrganizersService(query);

      console.log(
        "[ADMIN ORGANIZER LIST] Success:",
        {
          total: data.pagination.total,

          returned: data.items.length,

          duration:
            `${Date.now() - startTime}ms`,
        },
      );

      // Return response

      return res.status(200).json({
        success: true,

        message:
          "Organizers fetched successfully",

        data,
      });
    } catch (error) {
      return handleOrganizerError(
        error,
        res,
      );
    }
  };

// ==========================================
// API 2 - GET ORGANIZER DETAILS
// ==========================================

export const getOrganizerDetailsController =
  async (req: Request, res: Response) => {
    const startTime = Date.now();

    console.log(
      "\n[ADMIN ORGANIZER DETAILS] Request received",
    );

    try {
      // Validate business ID

      const businessId =
        organizerBusinessIdSchema.parse(
          req.params.businessId,
        );

      console.log(
        "[ADMIN ORGANIZER DETAILS] Business ID:",
        businessId,
      );

      // Fetch organizer details

      const data =
        await getOrganizerDetailsService(
          businessId,
        );

      console.log(
        "[ADMIN ORGANIZER DETAILS] Success:",
        {
          businessId,

          duration:
            `${Date.now() - startTime}ms`,
        },
      );

      // Return response

      return res.status(200).json({
        success: true,

        message:
          "Organizer details fetched successfully",

        data,
      });
    } catch (error) {
      return handleOrganizerError(
        error,
        res,
      );
    }
  };