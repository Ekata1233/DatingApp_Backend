import {
  Request,
  Response,
} from "express";

import {
  bookingIdParamsSchema,
  cancelEventBookingSchema,
} from "./eventCancellation.validation";

import {
  getCancellationPreviewService,
  cancelEventBookingService,
  getEventRefundStatusService,
} from "./eventCancellation.service";

import {
  EventCancellationError,
} from "./eventCancellation.helper";

// ======================================================
// AUTHENTICATED REQUEST TYPE
// ======================================================

type AuthenticatedRequest = Request & {
  user?: {
    id: string;
  };
};

// ======================================================
// COMMON ERROR HANDLER
// ======================================================

const handleCancellationError = (
  error: unknown,
  res: Response,
) => {
  console.error(
    "[EVENT CANCELLATION ERROR]",
    error,
  );

  if (
    error instanceof EventCancellationError
  ) {
    return res
      .status(error.statusCode)
      .json({
        success: false,

        message: error.message,
      });
  }

  return res.status(500).json({
    success: false,

    message:
      "Something went wrong. Please try again",
  });
};

// ======================================================
// 1. GET CANCELLATION PREVIEW
// ======================================================

export const getCancellationPreviewController =
  async (
    req: AuthenticatedRequest,
    res: Response,
  ) => {
    try {
      // ============================================
      // AUTHENTICATION
      // ============================================

      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,

          message: "Unauthorized",
        });
      }

      // ============================================
      // VALIDATE PARAMS
      // ============================================

      const parsed =
        bookingIdParamsSchema.safeParse(
          req.params,
        );

      if (!parsed.success) {
        return res.status(400).json({
          success: false,

          message: "Invalid booking ID",

          errors:
            parsed.error.flatten()
              .fieldErrors,
        });
      }

      // ============================================
      // CALL SERVICE
      // ============================================

      const data =
        await getCancellationPreviewService({
          userId,

          bookingId:
            parsed.data.bookingId,
        });

      return res.status(200).json({
        success: true,

        message:
          "Cancellation preview fetched successfully",

        data,
      });
    } catch (error) {
      return handleCancellationError(
        error,
        res,
      );
    }
  };

// ======================================================
// 2. CANCEL EVENT BOOKING
// ======================================================

export const cancelEventBookingController =
  async (
    req: AuthenticatedRequest,
    res: Response,
  ) => {
    try {
      // ============================================
      // AUTHENTICATION
      // ============================================

      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,

          message: "Unauthorized",
        });
      }

      // ============================================
      // VALIDATE PARAMS
      // ============================================

      const params =
        bookingIdParamsSchema.safeParse(
          req.params,
        );

      if (!params.success) {
        return res.status(400).json({
          success: false,

          message: "Invalid booking ID",

          errors:
            params.error.flatten()
              .fieldErrors,
        });
      }

      // ============================================
      // VALIDATE REQUEST BODY
      // ============================================

      const body =
        cancelEventBookingSchema.safeParse(
          req.body,
        );

      if (!body.success) {
        return res.status(400).json({
          success: false,

          message: "Validation failed",

          errors:
            body.error.flatten()
              .fieldErrors,
        });
      }

      // ============================================
      // CALL SERVICE
      // ============================================

      const data =
        await cancelEventBookingService({
          userId,

          bookingId:
            params.data.bookingId,

          ...body.data,
        });

      return res.status(200).json({
        success: true,

        message: data.message,

        data,
      });
    } catch (error) {
      return handleCancellationError(
        error,
        res,
      );
    }
  };

// ======================================================
// 3. GET REFUND STATUS
// ======================================================

export const getEventRefundStatusController =
  async (
    req: AuthenticatedRequest,
    res: Response,
  ) => {
    try {
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,

          message: "Unauthorized",
        });
      }

      const parsed =
        bookingIdParamsSchema.safeParse(
          req.params,
        );

      if (!parsed.success) {
        return res.status(400).json({
          success: false,

          message: "Invalid booking ID",

          errors:
            parsed.error.flatten()
              .fieldErrors,
        });
      }

      const data =
        await getEventRefundStatusService({
          userId,

          bookingId:
            parsed.data.bookingId,
        });

      return res.status(200).json({
        success: true,

        message:
          "Refund status fetched successfully",

        data,
      });
    } catch (error) {
      return handleCancellationError(
        error,
        res,
      );
    }
  };