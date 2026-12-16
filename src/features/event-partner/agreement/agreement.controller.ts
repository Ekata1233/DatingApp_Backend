import type {
  Request,
  Response,
} from "express";

import { z } from "zod";

import { Prisma } from "@prisma/client";

import {
  AgreementError,
  AgreementIdentity,
} from "./agreement.types";

import {
  submitAgreementSchema,
} from "./agreement.validation";

import {
  getOrganizerAgreementService,
  generateOrganizerAgreementService,
  downloadOrganizerAgreementService,
  submitOrganizerAgreementService,
  getOrganizerAgreementStatusService,
} from "./agreement.service";

// ==========================================
// PARTNER REQUEST
// ==========================================

type PartnerRequest = Request & {
  partner?: {
    id: string;
    role: string;
    businessId?: string | null;
  };
};

// ==========================================
// GET ORGANIZER IDENTITY
// ==========================================

const getOrganizerIdentity = (
  req: Request,
): AgreementIdentity => {
  const partner =
    (req as PartnerRequest).partner;

  if (!partner?.id) {
    throw new AgreementError(
      "Partner authentication required",
      401,
    );
  }

  if (partner.role !== "ORGANIZER") {
    throw new AgreementError(
      "Organizer access required",
      403,
    );
  }

  if (!partner.businessId) {
    throw new AgreementError(
      "Business details are required",
      400,
    );
  }

  return {
    partnerId: partner.id,
    businessId: partner.businessId,
  };
};

// ==========================================
// ERROR HANDLER
// ==========================================

export const handleAgreementError = (
  error: unknown,
  res: Response,
) => {
  if (error instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: error.issues,
    });
  }

  if (error instanceof AgreementError) {
    return res.status(
      error.statusCode,
    ).json({
      success: false,
      message: error.message,
    });
  }

  if (
    error instanceof
      Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  ) {
    return res.status(409).json({
      success: false,
      message:
        "Agreement was modified concurrently. Please retry.",
    });
  }

  console.error(
    "Organizer agreement error:",
    error,
  );

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
};

// ==========================================
// GET AGREEMENT
// ==========================================

export const getOrganizerAgreementController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const identity =
        getOrganizerIdentity(req);

      const data =
        await getOrganizerAgreementService(
          identity,
        );

      return res.status(200).json({
        success: true,
        message:
          "Partner agreement fetched successfully",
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
// GENERATE AGREEMENT
// ==========================================

export const generateOrganizerAgreementController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const identity =
        getOrganizerIdentity(req);

      const result =
        await generateOrganizerAgreementService(
          identity,
        );

      return res
        .status(
          result.isCreated ? 201 : 200,
        )
        .json({
          success: true,

          message: result.isCreated
            ? "Agreement generated successfully"
            : "Agreement already generated",

          data: result.agreement,
        });
    } catch (error) {
      return handleAgreementError(
        error,
        res,
      );
    }
  };

// ==========================================
// DOWNLOAD AGREEMENT
// ==========================================

export const downloadOrganizerAgreementController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const identity =
        getOrganizerIdentity(req);

      const data =
        await downloadOrganizerAgreementService(
          identity,
        );

      return res.status(200).json({
        success: true,
        message:
          "Agreement download URL fetched successfully",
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
// SUBMIT SIGNED AGREEMENT
// ==========================================

export const submitOrganizerAgreementController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      console.log(
        "[AGREEMENT] Submit controller started",
      );

      const identity =
        getOrganizerIdentity(req);

      if (!req.file) {
        throw new AgreementError(
          "Signed agreement PDF is required",
          400,
        );
      }

      const body =
        submitAgreementSchema.parse(
          req.body,
        );

      console.log(
        "[AGREEMENT] Validation successful",
      );

      const data =
        await submitOrganizerAgreementService({
          ...identity,
          ...body,
          file: req.file,
        });

      return res.status(200).json({
        success: true,

        message:
          "Signed agreement submitted successfully",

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
// GET AGREEMENT STATUS
// ==========================================

export const getOrganizerAgreementStatusController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const identity =
        getOrganizerIdentity(req);

      const data =
        await getOrganizerAgreementStatusService(
          identity,
        );

      return res.status(200).json({
        success: true,
        message:
          "Agreement status fetched successfully",
        data,
      });
    } catch (error) {
      return handleAgreementError(
        error,
        res,
      );
    }
  };