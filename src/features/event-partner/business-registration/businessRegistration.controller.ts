import type {
  Request,
  Response,
} from "express";

import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

import {
  submitRegistrationDocumentSchema,
  getRegistrationDocumentsQuerySchema,
  registrationDocumentIdSchema,
} from "./businessRegistration.validation";

import {
  BusinessRegistrationError,
  RegistrationOrganizer,
} from "./businessRegistration.types";

import {
  getRegistrationPdf,
} from "./businessRegistration.imagekit";

import {
  submitRegistrationDocumentService,
  getRegistrationDocumentsService,
  getRegistrationDocumentDetailsService,
} from "./businessRegistration.service";

// ==========================================
// AUTHENTICATED ORGANIZER REQUEST
// ==========================================

type RegistrationRequest = Request & {
  partner?: {
    id: string;
    role: string;
    businessId?: string | null;
  };
};

// ==========================================
// GET ORGANIZER
// ==========================================

const getOrganizer = (
  req: Request,
): RegistrationOrganizer => {
  const partner = (req as RegistrationRequest).partner;

  if (!partner?.id) {
    throw new BusinessRegistrationError(
      "Unauthorized",
      401,
    );
  }

  if (partner.role !== "ORGANIZER") {
    throw new BusinessRegistrationError(
      "Organizer access required",
      403,
    );
  }

  if (!partner.businessId) {
    throw new BusinessRegistrationError(
      "Business details not found",
      400,
    );
  }

  return {
    partnerId: partner.id,
    businessId: partner.businessId,
  };
};

// ==========================================
// COMMON ERROR HANDLER
// ==========================================

export const handleRegistrationError = (
  error: unknown,
  res: Response,
) => {
  if (error instanceof ZodError) {
    const errors: Record<string, string[]> = {};

    for (const issue of error.issues) {
      const field =
        issue.path.join(".") || "request";

      if (!errors[field]) {
        errors[field] = [];
      }

      errors[field].push(issue.message);
    }

    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors,
    });
  }

  if (error instanceof BusinessRegistrationError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  if (
    error instanceof
    Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Registration document already exists",
      });
    }

    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Registration document not found",
      });
    }

    if (error.code === "P2034") {
      return res.status(409).json({
        success: false,
        message: "Document was updated concurrently. Please try again.",
      });
    }
  }

  console.error(
    "[BUSINESS REGISTRATION] Error:",
    error,
  );

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
};

// ==========================================
// SUBMIT REGISTRATION DOCUMENT
// ==========================================

export const submitRegistrationDocumentController =
  async (req: Request, res: Response) => {
    try {
      const organizer = getOrganizer(req);

      if (!req.is("multipart/form-data")) {
        throw new BusinessRegistrationError(
          "multipart/form-data is required",
          415,
        );
      }

      const input =
        submitRegistrationDocumentSchema.parse(
          req.body,
        );

      const file = getRegistrationPdf(req);

      const result =
        await submitRegistrationDocumentService(
          organizer,
          input,
          file,
        );

      return res
        .status(result.isCreated ? 201 : 200)
        .json({
          success: true,

          message: result.isCreated
            ? "Document submitted for manual verification"
            : "Document resubmitted successfully",

          data: result.document,
        });
    } catch (error) {
      return handleRegistrationError(error, res);
    }
  };

// ==========================================
// GET ALL DOCUMENTS
// ==========================================

export const getRegistrationDocumentsController =
  async (req: Request, res: Response) => {
    try {
      const organizer = getOrganizer(req);

      const query =
        getRegistrationDocumentsQuerySchema.parse(
          req.query,
        );

      const data =
        await getRegistrationDocumentsService(
          organizer,
          query,
        );

      return res.status(200).json({
        success: true,

        message:
          "Registration documents fetched successfully",

        data,
      });
    } catch (error) {
      return handleRegistrationError(error, res);
    }
  };

// ==========================================
// GET DOCUMENT DETAILS
// ==========================================

export const getRegistrationDocumentDetailsController =
  async (req: Request, res: Response) => {
    try {
      const organizer = getOrganizer(req);

      const documentId =
        registrationDocumentIdSchema.parse(
          req.params.documentId,
        );

      const data =
        await getRegistrationDocumentDetailsService(
          organizer,
          documentId,
        );

      res.setHeader("Cache-Control", "no-store");

      return res.status(200).json({
        success: true,

        message:
          "Registration document fetched successfully",

        data,
      });
    } catch (error) {
      return handleRegistrationError(error, res);
    }
  };