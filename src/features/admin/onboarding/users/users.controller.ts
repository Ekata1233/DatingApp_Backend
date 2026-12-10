import { Request, Response } from "express";

import * as userService from "./users.service";

import {
  adminUserMatchesQuerySchema,
  adminUserWalletQuerySchema,
  adminUserPackageQuerySchema,
  adminUserGiftsQuerySchema,
  adminUserEventsQuerySchema,
} from "./users.validation";

// ==========================================
// GET ALL USERS CONTROLLER
// ==========================================

export const getAllUsersController = async (
  req: Request,
  res: Response,
) => {
  try {
    const users =
      await userService.getAllUsers();

    return res.status(200).json({
      success: true,
      message: "Users fetched successfully",
      data: users,
    });
  } catch (error: unknown) {
    console.error(
      "GET ALL USERS ERROR:",
      error,
    );

    return res.status(500).json({
      success: false,
      message: "Something went wrong",
    });
  }
};

// ==========================================
// GET SINGLE USER CONTROLLER
// ==========================================

export const getSingleUserController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = req.params.userId;

    // ========================================
    // STEP 1 - VALIDATE USER ID
    // ========================================

    if (
      typeof userId !== "string" ||
      !userId.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    // ========================================
    // STEP 2 - VALIDATE UUID
    // ========================================

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuidRegex.test(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid User ID format",
      });
    }

    // ========================================
    // STEP 3 - VALIDATE MAIN TYPE
    // ========================================

    const type =
      req.query.type ?? "overview";

    const allowedTypes = [
      "overview",
      "verification",
      "matches",
      "wallet",
      "package",
      "gifts",
      "events",
    ];

    if (
      typeof type !== "string" ||
      !allowedTypes.includes(type)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid user details type",
        allowedTypes,
      });
    }

    // ========================================
    // STEP 4 - OVERVIEW
    // ========================================

    if (type === "overview") {
      const user =
        await userService.getSingleUser(
          userId,
        );

      return res.status(200).json({
        success: true,
        message:
          "User overview fetched successfully",
        data: user,
      });
    }

    // ========================================
    // STEP 5 - VERIFICATION
    // ========================================

    if (type === "verification") {
      const verification =
        await userService.getAdminUserVerification(
          userId,
        );

      return res.status(200).json({
        success: true,
        message:
          "User verification fetched successfully",
        data: verification,
      });
    }

    // ========================================
    // STEP 6 - MATCHES
    // ========================================

    if (type === "matches") {
      const parsedQuery =
        adminUserMatchesQuerySchema.safeParse(
          req.query,
        );

      if (!parsedQuery.success) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid matches query parameters",

          errors:
            parsedQuery.error.flatten()
              .fieldErrors,
        });
      }

      const matches =
        await userService.getAdminUserMatches(
          userId,
          parsedQuery.data,
        );

      return res.status(200).json({
        success: true,
        message:
          "User matches fetched successfully",
        data: matches,
      });
    }

    // ========================================
    // STEP 7 - WALLET
    // ========================================

    if (type === "wallet") {
      const parsedQuery =
        adminUserWalletQuerySchema.safeParse(
          req.query,
        );

      if (!parsedQuery.success) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid wallet query parameters",

          errors:
            parsedQuery.error.flatten()
              .fieldErrors,
        });
      }

      const wallet =
        await userService.getAdminUserWallet(
          userId,
          parsedQuery.data,
        );

      return res.status(200).json({
        success: true,
        message:
          "User wallet fetched successfully",
        data: wallet,
      });
    }

    // ========================================
    // STEP 8 - PACKAGE
    // ========================================

    if (type === "package") {
      const parsedQuery =
        adminUserPackageQuerySchema.safeParse(
          req.query,
        );

      if (!parsedQuery.success) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid package query parameters",

          errors:
            parsedQuery.error.flatten()
              .fieldErrors,
        });
      }

      const { page, limit } =
        parsedQuery.data;

      const packageDetails =
        await userService.getAdminUserPackageService({
          userId,
          page,
          limit,
        });

      return res.status(200).json({
        success: true,
        message:
          "User package details fetched successfully",
        data: packageDetails,
      });
    }

    // ========================================
    // STEP 9 - GIFTS
    // ========================================

    if (type === "gifts") {
      const parsedQuery =
        adminUserGiftsQuerySchema.safeParse(
          req.query,
        );

      if (!parsedQuery.success) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid gifts query parameters",

          errors:
            parsedQuery.error.flatten()
              .fieldErrors,
        });
      }

      const gifts =
        await userService.getAdminUserGifts(
          userId,
          parsedQuery.data,
        );

      return res.status(200).json({
        success: true,
        message:
          "User gifts fetched successfully",
        data: gifts,
      });
    }

    // ========================================
    // STEP 10 - EVENTS
    // ========================================

    if (type === "events") {
      const parsedQuery =
        adminUserEventsQuerySchema.safeParse(
          req.query,
        );

      if (!parsedQuery.success) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid events query parameters",

          errors:
            parsedQuery.error.flatten()
              .fieldErrors,
        });
      }

      const {
        page,
        limit,
        status,
        eventDurationType,
      } = parsedQuery.data;

      const events =
        await userService.getAdminUserEventsService({
          userId,
          page,
          limit,
          status,
          eventDurationType,
        });

      return res.status(200).json({
        success: true,
        message:
          "User events fetched successfully",
        data: events,
      });
    }

    // ========================================
    // STEP 11 - FALLBACK
    // ========================================

    return res.status(400).json({
      success: false,
      message: "Invalid user details type",
    });
  } catch (error: unknown) {
    console.error(
      "GET SINGLE USER ERROR:",
      error,
    );

    // ========================================
    // USER NOT FOUND
    // ========================================

    if (
      error instanceof Error &&
      error.message === "User not found"
    ) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // ========================================
    // INTERNAL SERVER ERROR
    // ========================================

    return res.status(500).json({
      success: false,
      message: "Something went wrong",
    });
  }
};