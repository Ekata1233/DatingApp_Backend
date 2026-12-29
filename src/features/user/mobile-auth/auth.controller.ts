
import {
  Request,
  Response,
} from "express";
import { InvalidRefreshTokenError, refreshTokenService } from "./token.service";

import {
  AccountBlockedError,
  logoutService,
  sendOtp,
  verifyOtp,
} from "./auth.service";

/* =========================================================
   SEND OTP
========================================================= */

export const sendOtpController = async (
  req: Request,
  res: Response,
) => {
  try {
    const {
      phoneNumber,
    } = req.body;

    const result =
      await sendOtp({
        phoneNumber,
      });

    return res
      .status(200)
      .json({
        success: true,

        message:
          "OTP sent successfully",

        data: result,
      });
  } catch (error: any) {
    console.error(
      "Send OTP Error:",
      error,
    );

    // =====================================================
    // DELETED ACCOUNT
    // =====================================================

    if (
      error?.message ===
      "ACCOUNT_DELETED"
    ) {
      return res
        .status(403)
        .json({
          success: false,

          code:
            "ACCOUNT_DELETED",

          message:
            "This account has been deleted. You cannot login with this account.",
        });
    }

    return res
      .status(400)
      .json({
        success: false,

        message:
          error?.message ||
          "Failed to send OTP",
      });
  }
};

/* =========================================================
   VERIFY OTP
========================================================= */

/* =========================================================
   VERIFY OTP
========================================================= */

export const verifyOtpController = async (
  req: Request,
  res: Response,
) => {
  try {
    const {
      phoneNumber,
      otp,
      referralCode,
    } = req.body;

    const result = await verifyOtp({
      supportsRefresh: req.body.supportsRefresh === true,
      phoneNumber,
      otp,
      referralCode,
    });

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      success: true,

      message: "OTP verified successfully",

      data: result,
    });

  } catch (error: any) {

    // =====================================================
    // BLOCKED ACCOUNT
    // =====================================================

    if (error instanceof AccountBlockedError) {
      return res.status(403).json({
        success: false,

        code: "ACCOUNT_BLOCKED",

        message: error.message,

        data: {
          account_status: "BLOCKED",

          is_account_blocked: true,

          blocked_reason:
            error.blocked_reason ||
            "Violation of community guidelines.",

          blocked_at: error.blocked_at,

          report_count: error.report_count,
        },
      });
    }

    console.error("Verify OTP Error:", error);

    // =====================================================
    // DELETED ACCOUNT
    // =====================================================

    if (error?.message === "ACCOUNT_DELETED") {
      return res.status(403).json({
        success: false,

        code: "ACCOUNT_DELETED",

        message:
          "This account has been deleted. You cannot login with this account.",
      });
    }

    // =====================================================
    // OTHER ERRORS
    // =====================================================

    return res.status(400).json({
      success: false,

      message:
        error?.message ||
        "OTP verification failed",
    });
  }
};

/* =========================================================
   REFRESH TOKEN
========================================================= */

export const refreshTokenController = async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const data = await refreshTokenService(req.body?.refreshToken);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    if (error instanceof InvalidRefreshTokenError) {
      return res.status(401).json({
        success: false,
        code: "REFRESH_TOKEN_INVALID",
        message: "Please log in again",
      });
    }
    return res.status(500).json({ success: false, message: "Unable to refresh token" });
  }
};

export const logoutController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId =
      (req as any).user.id;

    const sessionId =
      (req as any).user
        .sessionId;

    const result =
      await logoutService(
        userId,
        sessionId,
      );

    return res
      .status(200)
      .json({
        success: true,
        message:
          result.message,
      });
  } catch (error: any) {
    console.error(
      "Logout Error:",
      error,
    );

    return res
      .status(400)
      .json({
        success: false,

        message:
          error?.message ||
          "Logout failed",
      });
  }
};






// import { Request, Response } from "express";
// import { logoutService, sendOtp, verifyOtp } from "./auth.service";

// export const sendOtpController = async (
//   req: Request,
//   res: Response,
// ) => {
//   try {
//     const { phoneNumber } = req.body;

//     const result = await sendOtp({
//       phoneNumber,
//     });

//     return res.status(200).json({
//       success: true,
//       message: "OTP sent successfully",
//       data: result,
//     });
//   } catch (error: any) {

//   // =====================================================
//   // DELETED ACCOUNT
//   // =====================================================

//   if (error?.message === "ACCOUNT_DELETED") {
//     return res.status(403).json({
//       success: false,
//       code: "ACCOUNT_DELETED",
//       message:
//         "This account has been deleted. You cannot login with this account.",
//     });
//   }

//   return res.status(400).json({
//     success: false,
//     message:
//       error?.message || "Failed to send OTP",
//   });
//   }
// };

// export const verifyOtpController = async (
//   req: Request,
//   res: Response,
// ) => {
//   try {
//     const {
//       phoneNumber,
//       otp,
//       referralCode,
//     } = req.body;

//     const result = await verifyOtp({
//       phoneNumber,
//       otp,
//       referralCode,
//     });

//     return res.status(200).json({
//       success: true,
//       message: "OTP verified successfully",
//       data: result,
//     });

//   } catch (error: any) {

//     // =====================================================
//     // DELETED ACCOUNT
//     // =====================================================

//     if (error?.message === "ACCOUNT_DELETED") {
//       return res.status(403).json({
//         success: false,
//         code: "ACCOUNT_DELETED",
//         message:
//           "This account has been deleted. You cannot login with this account.",
//       });
//     }

//     return res.status(400).json({
//       success: false,
//       message:
//         error?.message || "OTP verification failed",
//     });
//   }
// };

// export const logoutController = async (
//   req: Request,
//   res: Response,
// ) => {
//   try {
//     const userId = (req as any).user.id;
//     const sessionId = (req as any).user.sessionId;

//     const result = await logoutService(
//       userId,
//       sessionId,
//     );

//     return res.status(200).json({
//       success: true,
//       message: result.message,
//     });
//   } catch (error: any) {
//     return res.status(400).json({
//       success: false,
//       message: error.message || "Logout failed",
//     });
//   }
// };
