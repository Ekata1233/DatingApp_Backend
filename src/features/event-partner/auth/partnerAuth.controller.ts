import { Request, Response } from "express";
import { InvalidPartnerRefresh } from "./partnerToken.service";
import { z } from "zod";
import { getOrganizerStepName } from "../onboarding/organizer/organizer-progress";

import {
  refreshPartnerToken,
  sendPartnerOtp,
  verifyPartnerOtp,
  selectPartnerRole,
  partnerLogoutService,
  savePartnerDeviceTokenService,
} from "./partnerAuth.service";

import {
  PartnerRequest,
} from "../../../types/partnerAuth.types";

// ======================================================
// 1. SEND OTP
// ======================================================

export const sendOtp = async (
  req: Request,
  res: Response,
) => {
  try {
    const {
      phoneNumber,
      type,
      businessId,
    } = req.body;

    const result = await sendPartnerOtp({
      phoneNumber,
      type,
      businessId,
    });

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully",
      data: result,
    });

  } catch (error) {
    return res.status(400).json({
      success: false,

      message:
        error instanceof Error
          ? error.message
          : "Failed to send OTP",
    });
  }
};

// ======================================================
// 2. VERIFY OTP
// ======================================================

export const verifyOtp = async (
  req: Request,
  res: Response,
) => {
  try {
    const {
      phoneNumber,
      otp,
      type,
      deviceToken,
      businessId,
    } = req.body;

    const result = await verifyPartnerOtp({
      supportsRefresh: req.body.supportsRefresh === true,
      phoneNumber,
      otp,
      type,
      deviceToken,
      businessId,
    });

    const status = result.is_register ? 201 : 200;
    const message = result.is_register ? "Registration successful" : "Login successful";
    const roleFlags = {
      isOrganizer: result.role === "ORGANIZER",
      isHost: result.role === "HOST",
    };

    if (result.type === "HOST") {
      const { tokens, partner, pendingInvitations, hostData, ...data } = result;
      const Host_Data = (hostData ?? pendingInvitations ?? []).map(({ business, ...host }) => ({
        ...host,
        business: {
          id: business.id,
          legalName: business.legalName,
          brandName: business.brandName,
        },
      }));
      return res.status(status).json({
        success: true,
        message,
        ...tokens,
        Host_Data,
        data: { Organizer_Data: partner, ...data, ...roleFlags },
      });
    }

    const { tokens, partner, role, onboardingStep, onboardingCompleted, is_register, nextScreen } = result;
    const { businesses, hosts, ...profile } = partner;

    return res.status(status).json({
      success: true,
      message,
      ...tokens,
      data: {
        partner: profile,
        role,
        onboardingStep,
        onboardingCompleted,
        is_register,
        ...roleFlags,
        nextScreen,
        nextStep: result.role === "ORGANIZER" && !result.onboardingCompleted
          ? getOrganizerStepName(result.onboardingStep)
          : null,
      },
    });

  } catch (error) {
    return res.status(400).json({
      success: false,

      message:
        error instanceof Error
          ? error.message
          : "OTP verification failed",
    });
  }
};

// ======================================================
// 3. SELECT ROLE
// ======================================================

export const selectRole = async (
  req: Request,
  res: Response,
) => {
  try {
    const partner =
      (req as PartnerRequest).partner;

    if (!partner) {
      return res.status(401).json({
        success: false,
        message: "Partner authentication required",
      });
    }

    const {
      role,
      businessId,
    } = req.body;

    const result = await selectPartnerRole({
      partnerId: partner.id,

      sessionId: partner.sessionId,

      role,
      businessId,
    });

    return res.status(200).json({
      success: true,
      message: "Role selected successfully",
      data: result,
    });

  } catch (error) {
    return res.status(400).json({
      success: false,

      message:
        error instanceof Error
          ? error.message
          : "Failed to select role",
    });
  }
};

const partnerDeviceTokenSchema = z.object({
  deviceToken: z.string().trim().min(1),
});

export async function savePartnerDeviceToken(req: PartnerRequest, res: Response) {
  const partner = req.partner;
  if (!partner) {
    return res.status(401).json({ success: false, message: "Partner authentication required" });
  }

  const body = partnerDeviceTokenSchema.safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({ success: false, message: "A non-empty deviceToken is required" });
  }

  try {
    const saved = await savePartnerDeviceTokenService(partner.id, partner.sessionId, body.data.deviceToken);
    if (!saved) {
      return res.status(401).json({ success: false, message: "Partner session expired" });
    }
    return res.json({ success: true, message: "Device token saved successfully" });
  } catch (error) {
    console.error("Failed to save partner device token", error);
    return res.status(500).json({ success: false, message: "Failed to save device token" });
  }
}

// ======================================================
// 4. LOGOUT
// ======================================================

export const logout = async (
  req: Request,
  res: Response,
) => {
  try {
    const partner =
      (req as PartnerRequest).partner;

    if (!partner) {
      return res.status(401).json({
        success: false,
        message: "Partner authentication required",
      });
    }

    const result = await partnerLogoutService(
      partner.id,
      partner.sessionId,
    );

    return res.status(200).json({
      success: true,
      message: result.message,
    });

  } catch (error) {
    return res.status(400).json({
      success: false,

      message:
        error instanceof Error
          ? error.message
          : "Logout failed",
    });
  }
};

export async function refreshToken(req: Request, res: Response) {
  try {
    const tokens = await refreshPartnerToken(req.body?.refreshToken);
    return res.status(200).json({ success: true, ...tokens });
  } catch (error) {
    if (error instanceof InvalidPartnerRefresh) {
      return res.status(401).json({ success: false, message: "Invalid or expired refresh token" });
    }
    return res.status(500).json({ success: false, message: "Unable to refresh session" });
  }
}
