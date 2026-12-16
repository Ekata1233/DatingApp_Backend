import type {
  Request,
  Response,
} from "express";

import { z } from "zod";

import {
  savePartnerAgreementSchema,
} from "./partnerAgreement.validation";

import {
  savePartnerAgreementService,
  getPartnerAgreementService,
} from "./partnerAgreement.service";

import {
  PartnerAgreementError,
} from "./partnerAgreement.types";

// ==========================================
// ERROR HANDLER
// ==========================================

const handleAgreementError = (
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

  if (error instanceof PartnerAgreementError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error(
    "Partner agreement error:",
    error,
  );

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
};

// ==========================================
// CREATE OR UPDATE AGREEMENT
// ==========================================

export const savePartnerAgreementController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const data =
        savePartnerAgreementSchema.parse(
          req.body,
        );

      const result =
        await savePartnerAgreementService(data);

      return res.status(200).json({
        success: true,
        message: result.message,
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
// GET PARTNER AGREEMENT
// ==========================================

export const getPartnerAgreementController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const agreement =
        await getPartnerAgreementService();

      return res.status(200).json({
        success: true,

        message: agreement
          ? "Partner agreement fetched successfully"
          : "Partner agreement not created yet",

        data: agreement,
      });
    } catch (error) {
      return handleAgreementError(
        error,
        res,
      );
    }
  };