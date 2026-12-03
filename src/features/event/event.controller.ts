import { Request, Response } from "express";
import { ZodError } from "zod";

import {
  EventBookingError,
  getEventBookingPaymentSuccess,
  getUserEventBookingsService,
} from "./event.service";

import {
  bookingIdSchema,
  getUserEventBookingsSchema,
  cancelEventBookingSchema,
} from "./event.validation";

// ============================================
// COMMON ERROR HANDLER
// ============================================

const handleBookingError = (
  res: Response,
  error: unknown,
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

  if (error instanceof EventBookingError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error("EVENT BOOKING ERROR:", error);

  return res.status(500).json({
    success: false,
    message: "Something went wrong",
  });
};

// ============================================
// 1. PAYMENT SUCCESS
// ============================================

export const getEventBookingPaymentSuccessController =
  async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const bookingId = bookingIdSchema.parse(
        req.params.bookingId,
      );

      const data =
        await getEventBookingPaymentSuccess(
          userId,
          bookingId,
        );

      return res.status(200).json({
        success: true,

        message:
          "Event booking payment details fetched successfully",

        data,
      });
    } catch (error) {
      return handleBookingError(res, error);
    }
  };

// ============================================
// 2. MY TICKETS
// ============================================

export const getUserEventBookingsController =
  async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const query =
        getUserEventBookingsSchema.parse(req.query);

      const data =
        await getUserEventBookingsService({
          userId,

          status: query.status,

          page: query.page,

          limit: query.limit,
        });

      return res.status(200).json({
        success: true,

        message:
          "Your event bookings fetched successfully",

        data,
      });
    } catch (error) {
      return handleBookingError(res, error);
    }
  };

// ============================================
// 3. CANCEL EVENT BOOKING
// ============================================

// export const cancelEventBookingController =
//   async (req: Request, res: Response) => {
//     try {
//       const userId = (req as any).user?.id;

//       if (!userId) {
//         return res.status(401).json({
//           success: false,
//           message: "Unauthorized",
//         });
//       }

//       const bookingId = bookingIdSchema.parse(
//         req.params.bookingId,
//       );

//       const input =
//         cancelEventBookingSchema.parse(req.body);

//       const data =
//         await cancelEventBookingService(
//           userId,
//           bookingId,
//           input,
//         );

//       return res.status(200).json({
//         success: true,

//         message:
//           data.refundStatus === "REQUESTED"
//             ? "Booking cancelled and refund requested successfully"
//             : "Booking cancelled successfully",

//         data,
//       });
//     } catch (error) {
//       return handleBookingError(res, error);
//     }
//   };