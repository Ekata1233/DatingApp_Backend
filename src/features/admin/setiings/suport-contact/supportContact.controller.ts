import type {
  Request,
  Response,
} from "express";

import { ZodError } from "zod";

import {
  createSupportContactSchema,
  updateSupportContactSchema,
  supportContactIdSchema,
  getSupportContactsQuerySchema,
} from "./supportContact.validation";

import {
  createSupportContactService,
  updateSupportContactService,
  getAllSupportContactsService,
} from "./supportContact.service";

import {
  SupportContactError,
} from "./supportContact.types";

// ==========================================
// ERROR HANDLER
// ==========================================

const handleSupportContactError = (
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

  if (error instanceof SupportContactError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error(
    "Support Contact Error:",
    error,
  );

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
};

// ==========================================
// CREATE SUPPORT CONTACT
// ==========================================

export const createSupportContactController =
  async (req: Request, res: Response) => {
    try {
      const input =
        createSupportContactSchema.parse(req.body);

      const contact =
        await createSupportContactService(input);

      return res.status(201).json({
        success: true,
        message:
          "Support contact created successfully",
        data: contact,
      });
    } catch (error) {
      return handleSupportContactError(error, res);
    }
  };

// ==========================================
// UPDATE SUPPORT CONTACT
// ==========================================

export const updateSupportContactController =
  async (req: Request, res: Response) => {
    try {
      const { id } =
        supportContactIdSchema.parse(req.params);

      const input =
        updateSupportContactSchema.parse(req.body);

      const contact =
        await updateSupportContactService(
          id,
          input,
        );

      return res.status(200).json({
        success: true,
        message:
          "Support contact updated successfully",
        data: contact,
      });
    } catch (error) {
      return handleSupportContactError(error, res);
    }
  };

// ==========================================
// GET ALL SUPPORT CONTACTS
// ==========================================

export const getAllSupportContactsController =
  async (req: Request, res: Response) => {
    try {
      const input =
        getSupportContactsQuerySchema.parse(
          req.query,
        );

      const result =
        await getAllSupportContactsService(input);

      return res.status(200).json({
        success: true,
        message:
          "Support contacts fetched successfully",
        data: result,
      });
    } catch (error) {
      return handleSupportContactError(error, res);
    }
  };