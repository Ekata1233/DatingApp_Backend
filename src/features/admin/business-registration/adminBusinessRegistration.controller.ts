import type {
  Request,
  Response,
} from "express";

import { z } from "zod";

import {
  BusinessRegistrationError,
} from "../../event-partner/business-registration/businessRegistration.types";

import {
  handleRegistrationError,
} from "../../event-partner/business-registration/businessRegistration.controller";

import {
  adminRegistrationDocumentIdSchema,
  getAdminRegistrationDocumentsQuerySchema,
  reviewRegistrationDocumentSchema,
} from "./adminBusinessRegistration.validation";

import {
  getAdminRegistrationDocumentsService,
  getAdminRegistrationDocumentDetailsService,
  reviewRegistrationDocumentService,
} from "./adminBusinessRegistration.service";

// ==========================================
// AUTHENTICATED ADMIN REQUEST
// ==========================================

type AdminRegistrationRequest = Request & {
  admin?: {
    id: string;
  };
};

// ==========================================
// GET ADMIN ID
// ==========================================

const getAdminId = (req: Request): string => {
  const admin =
    (req as AdminRegistrationRequest).admin;

  if (!admin?.id) {
    throw new BusinessRegistrationError(
      "Admin authentication required",
      401,
    );
  }

  return z.string().uuid().parse(admin.id);
};

// ==========================================
// GET ALL REGISTRATION DOCUMENTS
// ==========================================

export const getAdminRegistrationDocumentsController =
  async (req: Request, res: Response) => {
    try {
      getAdminId(req);

      const query =
        getAdminRegistrationDocumentsQuerySchema.parse(
          req.query,
        );

      const data =
        await getAdminRegistrationDocumentsService(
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

export const getAdminRegistrationDocumentDetailsController =
  async (req: Request, res: Response) => {
    try {
      getAdminId(req);

      const documentId =
        adminRegistrationDocumentIdSchema.parse(
          req.params.documentId,
        );

      const data =
        await getAdminRegistrationDocumentDetailsService(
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

// ==========================================
// REVIEW DOCUMENT
// ==========================================

export const reviewRegistrationDocumentController =
  async (req: Request, res: Response) => {
    try {
      const adminId = getAdminId(req);

      const documentId =
        adminRegistrationDocumentIdSchema.parse(
          req.params.documentId,
        );

      const input =
        reviewRegistrationDocumentSchema.parse(
          req.body,
        );

      const data =
        await reviewRegistrationDocumentService(
          documentId,
          adminId,
          input,
        );

      const messages = {
        UNDER_REVIEW:
          "Registration document is under review",

        VERIFIED:
          "Registration document verified successfully",

        REJECTED:
          "Registration document rejected successfully",
      };

      return res.status(200).json({
        success: true,

        message: messages[input.status],

        data,
      });
    } catch (error) {
      return handleRegistrationError(error, res);
    }
  };