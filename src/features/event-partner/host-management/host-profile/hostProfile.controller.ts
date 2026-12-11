import type { Response } from "express";
import type { UploadedFile } from "express-fileupload";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { getBrandImageExtension } from "../../organizer-management/brand-page.validation";

import * as hostProfileService from "./hostProfile.service";

import {
  maxPortfolioPhotos,
  parseHostProfileForm,
  updateHostProfileSchema,
} from "./hostProfile.validation";

import {
  type HostProfileImage,
  HostProfileServiceError,
} from "./hostProfile.types";

const readProfileImage = (file: UploadedFile, field: string): HostProfileImage => {
  const extension = getBrandImageExtension(file);
  if (!extension) {
    throw new HostProfileServiceError(`Each ${field} image must be a JPEG or PNG up to 5 MB`);
  }
  return { data: file.data, extension };
};

// ==========================================
// GET HOST PROFILE CONTROLLER
// ==========================================

export const getHostProfileController = async (
  req: PartnerRequest,
  res: Response,
) => {
  try {
    const partner = req.partner;

    if (!partner) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (partner.role !== "HOST") {
      return res.status(403).json({
        success: false,
        message: "Only hosts can access this API",
      });
    }

    if (!partner.businessId) {
      return res.status(400).json({
        success: false,
        message: "Business ID is required",
      });
    }

    const data =
      await hostProfileService.getHostProfileService({
        partnerId: partner.id,
        businessId: partner.businessId,
      });

    return res.status(200).json({
      success: true,
      message: "Host profile fetched successfully",
      data,
    });
  } catch (error: unknown) {
    if (error instanceof HostProfileServiceError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error(
      "GET HOST PROFILE ERROR:",
      error,
    );

    return res.status(500).json({
      success: false,
      message: "Something went wrong",
    });
  }
};

// ==========================================
// UPDATE HOST PROFILE CONTROLLER
// ==========================================

export const updateHostProfileController = async (
  req: PartnerRequest,
  res: Response,
) => {
  try {
    // ==========================================
    // STEP 1 - VALIDATE AUTHENTICATION
    // ==========================================

    const partner = req.partner;

    if (!partner) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (partner.role !== "HOST") {
      return res.status(403).json({
        success: false,
        message: "Only hosts can update their profile",
      });
    }

    if (!partner.businessId) {
      return res.status(400).json({
        success: false,
        message: "Business ID is required",
      });
    }

    // ==========================================
    // STEP 2 - VALIDATE REQUEST BODY
    // ==========================================

    const files = req.files ?? {};
    if (Object.keys(files).some((field) => field !== "photo" && field !== "portfolioPhotos")) {
      throw new HostProfileServiceError("Use photo or portfolioPhotos for file uploads");
    }

    const file = files.photo;
    if (Array.isArray(file)) {
      throw new HostProfileServiceError("Upload at most one file in the photo field");
    }
    const photo = file ? readProfileImage(file, "profile photo") : undefined;

    const portfolioFiles = [files.portfolioPhotos ?? []].flat();
    if (portfolioFiles.length > maxPortfolioPhotos) {
      throw new HostProfileServiceError(`Maximum ${maxPortfolioPhotos} portfolio photos are allowed`);
    }
    const portfolioImages = portfolioFiles.map((file) => readProfileImage(file, "portfolio"));

    const body = req.is("multipart/form-data")
      ? parseHostProfileForm(req.body ?? {})
      : req.body ?? {};
    const validation = updateHostProfileSchema.safeParse(body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",

        errors: validation.error.issues.map(
          (issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          }),
        ),
      });
    }

    if (portfolioImages.length && validation.data.portfolioPhotos !== undefined) {
      throw new HostProfileServiceError("Send portfolioPhotos as either files or a JSON URL array");
    }

    if (!photo && !portfolioImages.length && Object.values(validation.data).every((value) => value === undefined)) {
      throw new HostProfileServiceError("At least one profile field or image is required to update");
    }

    // ==========================================
    // STEP 3 - CALL SERVICE
    // ==========================================

    const data =
      await hostProfileService.updateHostProfileService({
        partnerId: partner.id,
        businessId: partner.businessId,
        data: validation.data,
        photo,
        portfolioImages,
      });

    // ==========================================
    // STEP 4 - SUCCESS RESPONSE
    // ==========================================

    return res.status(200).json({
      success: true,
      message: "Host profile updated successfully",
      data,
    });
  } catch (error: unknown) {
    if (error instanceof HostProfileServiceError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error(
      "UPDATE HOST PROFILE ERROR:",
      error,
    );

    return res.status(500).json({
      success: false,
      message: "Something went wrong",
    });
  }
};
