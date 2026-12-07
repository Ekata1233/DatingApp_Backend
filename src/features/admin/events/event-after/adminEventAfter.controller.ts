import type {
  Request,
  Response,
} from "express";

import { Prisma } from "@prisma/client";

import { ZodError } from "zod";

import {
  createAdminEventAfterSchema,
  updateAdminEventAfterSchema,
  toggleAdminEventAfterSchema,
} from "./adminEventAfter.validation";

import {
  AdminEventAfterError,
  createAdminEventAfterService,
  getAdminEventAfterService,
  updateAdminEventAfterService,
  toggleAdminEventAfterService,
  deleteAdminEventAfterService,
} from "./adminEventAfter.service";

// ==========================================
// COMMON ERROR HANDLER
// ==========================================

const handleAdminEventAfterError = (
  error: unknown,
  res: Response,
) => {
  console.error(
    "[ADMIN EVENT AFTER] Error:",
    error,
  );

  // ========================================
  // ZOD VALIDATION ERROR
  // ========================================

  if (error instanceof ZodError) {
    const errors: Record<string, string[]> = {};

    error.issues.forEach((issue) => {
      const field =
        issue.path.join(".") || "body";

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

  if (error instanceof AdminEventAfterError) {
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
    // Duplicate global configuration

    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,

        message:
          "After event configuration already exists. Please use update API.",
      });
    }

    // Configuration not found

    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,

        message:
          "After event configuration not found. Please create it first.",
      });
    }

    // Database write conflict

    if (error.code === "P2034") {
      return res.status(409).json({
        success: false,

        message:
          "Unable to complete operation. Please try again.",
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
// CREATE AFTER EVENT CONFIGURATION
// ==========================================

export const createAdminEventAfterController =
  async (req: Request, res: Response) => {
    try {
      console.log(
        "[ADMIN EVENT AFTER CREATE] Request received",
      );

      const input =
        createAdminEventAfterSchema.parse(
          req.body,
        );

      const data =
        await createAdminEventAfterService(
          input,
        );

      return res.status(201).json({
        success: true,

        message:
          "After event configuration created successfully",

        data,
      });
    } catch (error) {
      return handleAdminEventAfterError(
        error,
        res,
      );
    }
  };

// ==========================================
// GET AFTER EVENT CONFIGURATION
// ==========================================

export const getAdminEventAfterController =
  async (_req: Request, res: Response) => {
    try {
      console.log(
        "[ADMIN EVENT AFTER GET] Request received",
      );

      const data =
        await getAdminEventAfterService();

      return res.status(200).json({
        success: true,

        message:
          "After event configuration fetched successfully",

        data,
      });
    } catch (error) {
      return handleAdminEventAfterError(
        error,
        res,
      );
    }
  };

// ==========================================
// UPDATE AFTER EVENT CONFIGURATION
// ==========================================

export const updateAdminEventAfterController =
  async (req: Request, res: Response) => {
    try {
      console.log(
        "[ADMIN EVENT AFTER UPDATE] Request received",
      );

      const input =
        updateAdminEventAfterSchema.parse(
          req.body,
        );

      const data =
        await updateAdminEventAfterService(
          input,
        );

      return res.status(200).json({
        success: true,

        message:
          "After event configuration updated successfully",

        data,
      });
    } catch (error) {
      return handleAdminEventAfterError(
        error,
        res,
      );
    }
  };

// ==========================================
// TOGGLE AFTER EVENT CONFIGURATION
// ==========================================

export const toggleAdminEventAfterController =
  async (req: Request, res: Response) => {
    try {
      console.log(
        "[ADMIN EVENT AFTER TOGGLE] Request received",
      );

      const input =
        toggleAdminEventAfterSchema.parse(
          req.body,
        );

      const data =
        await toggleAdminEventAfterService(
          input,
        );

      return res.status(200).json({
        success: true,

        message: input.isActive
          ? "After event section activated successfully"
          : "After event section deactivated successfully",

        data,
      });
    } catch (error) {
      return handleAdminEventAfterError(
        error,
        res,
      );
    }
  };

// ==========================================
// DELETE AFTER EVENT CONFIGURATION
// ==========================================

export const deleteAdminEventAfterController =
  async (_req: Request, res: Response) => {
    try {
      console.log(
        "[ADMIN EVENT AFTER DELETE] Request received",
      );

      const data =
        await deleteAdminEventAfterService();

      return res.status(200).json({
        success: true,

        message:
          "After event configuration deleted successfully",

        data,
      });
    } catch (error) {
      return handleAdminEventAfterError(
        error,
        res,
      );
    }
  };