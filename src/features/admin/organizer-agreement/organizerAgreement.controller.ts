import type {
  Request,
  Response,
} from "express";

import {
  AgreementError,
} from "../../event-partner/agreement/agreement.types";

import {
  handleAgreementError,
} from "../../event-partner/agreement/agreement.controller";

import {
  organizerAgreementIdSchema,
  getOrganizerAgreementsQuerySchema,
  reviewOrganizerAgreementSchema,
} from "./organizerAgreement.validation";

import {
  getAllOrganizerAgreementsService,
  getOrganizerAgreementDetailsService,
  reviewOrganizerAgreementService,
} from "./organizerAgreement.service";

// ==========================================
// AUTHENTICATED ADMIN REQUEST
// ==========================================

type AdminRequest = Request & {
  admin?: {
    id: string;
  };
};

// ==========================================
// GET AUTHENTICATED ADMIN ID
// ==========================================

const getAdminId = (
  req: Request,
): string => {
  const admin =
    (req as AdminRequest).admin;

  if (!admin?.id) {
    throw new AgreementError(
      "Admin authentication required",
      401,
    );
  }

  return admin.id;
};

// ==========================================
// GET ALL ORGANIZER AGREEMENTS
// ==========================================

export const getAllOrganizerAgreementsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const query =
        getOrganizerAgreementsQuerySchema.parse(
          req.query,
        );

      const data =
        await getAllOrganizerAgreementsService(
          query,
        );

      return res.status(200).json({
        success: true,

        message:
          "Organizer agreements fetched successfully",

        data,
      });
    } catch (error) {
      return handleAgreementError(
        error,
        res,
      );
    }
  };

// ==========================================
// GET ORGANIZER AGREEMENT DETAILS
// ==========================================

export const getOrganizerAgreementDetailsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const { agreementId } =
        organizerAgreementIdSchema.parse(
          req.params,
        );

      const data =
        await getOrganizerAgreementDetailsService(
          agreementId,
        );

      return res.status(200).json({
        success: true,

        message:
          "Organizer agreement details fetched successfully",

        data,
      });
    } catch (error) {
      return handleAgreementError(
        error,
        res,
      );
    }
  };

// ==========================================
// REVIEW ORGANIZER AGREEMENT
// ==========================================

export const reviewOrganizerAgreementController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      // TEMPORARY: LOCAL DEVELOPMENT ONLY

      if (process.env.NODE_ENV !== "development") {
        return res.status(403).json({
          success: false,
          message: "Admin authentication must be configured",
        });
      }

      // VALIDATE AGREEMENT ID

      const { agreementId } =
        organizerAgreementIdSchema.parse(
          req.params,
        );

      // VALIDATE REQUEST BODY

      const body =
        reviewOrganizerAgreementSchema.parse(
          req.body,
        );

      // REVIEW AGREEMENT

      const data =
        await reviewOrganizerAgreementService({
          ...body,

          agreementId,

          adminId: null,
        });

      // SUCCESS MESSAGES

      const messages = {
        UNDER_REVIEW:
          "Agreement is now under review",

        APPROVED:
          "Agreement approved successfully",

        REJECTED:
          "Agreement rejected successfully",
      };

      return res.status(200).json({
        success: true,

        message:
          messages[body.status],

        data,
      });
    } catch (error) {
      return handleAgreementError(
        error,
        res,
      );
    }
  };