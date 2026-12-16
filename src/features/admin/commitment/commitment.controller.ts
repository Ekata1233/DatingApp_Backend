import {
  Request,
  Response,
} from "express";

import { ZodError } from "zod";

import {
  commitmentIdSchema,
  getCommitmentsQuerySchema,
} from "./commitment.validation";

import {
  getAllCommitmentsService,
  getCommitmentDetailsService,
  getCommitmentRequestDetailsService,
} from "./commitment.service";

import {
  CommitmentError,
} from "./commitment.types";

// ======================================================
// ERROR HANDLER
// ======================================================

const handleCommitmentError = (
  error: unknown,
  res: Response,
) => {
  if (error instanceof ZodError) {
    return res.status(400).json({
      success: false,

      message: "Validation failed",

      errors: error.issues.map(
        (issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        }),
      ),
    });
  }

  if (error instanceof CommitmentError) {
    return res.status(
      error.statusCode,
    ).json({
      success: false,
      message: error.message,
    });
  }

  console.error(
    "[ADMIN COMMITMENT] Error:",
    error,
  );

  return res.status(500).json({
    success: false,

    message:
      "Internal server error",
  });
};

// ======================================================
// GET ALL COMMITMENTS
// ======================================================

export const getAllCommitmentsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const query =
        getCommitmentsQuerySchema.parse(
          req.query,
        );

      const result =
        await getAllCommitmentsService(
          query,
        );

      res.setHeader(
        "Cache-Control",
        "no-store",
      );

      return res.status(200).json({
        success: true,

        message:
          "Commitments fetched successfully",

        data: result,
      });
    } catch (error) {
      return handleCommitmentError(
        error,
        res,
      );
    }
  };

// ======================================================
// GET COMMITMENT DETAILS
// ======================================================

export const getCommitmentDetailsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const relationshipId =
        commitmentIdSchema.parse(
          req.params.relationshipId,
        );

      const result =
        await getCommitmentDetailsService(
          relationshipId,
        );

      res.setHeader(
        "Cache-Control",
        "no-store",
      );

      return res.status(200).json({
        success: true,

        message:
          "Commitment details fetched successfully",

        data: result,
      });
    } catch (error) {
      return handleCommitmentError(
        error,
        res,
      );
    }
  };

  export const getCommitmentRequestDetailsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const proposalId =
        commitmentIdSchema.parse(
          req.params.proposalId,
        );

      const data =
        await getCommitmentRequestDetailsService(
          proposalId,
        );

      res.setHeader(
        "Cache-Control",
        "no-store",
      );

      return res.status(200).json({
        success: true,

        message:
          "Commitment request details fetched successfully",

        data,
      });
    } catch (error) {
      return handleCommitmentError(
        error,
        res,
      );
    }
  };