import type { Response } from "express";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";

import {
  getHostSummaryService,
  HostSummaryError,
} from "./hostSummary.service";

import {
  hostSummaryQuerySchema,
} from "./hostSummary.validation";

export const getHostSummaryController = async (
  req: PartnerRequest,
  res: Response,
) => {
  const startTime = Date.now();

  console.log(
    "\n[HOST SUMMARY] Request received",
  );

  try {
    // =====================================================
    // STEP 1 - AUTHENTICATION
    // =====================================================

    const partner = req.partner;

    if (!partner?.id || !partner.businessId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized host",
      });
    }

    if (partner.role !== "HOST") {
      return res.status(403).json({
        success: false,
        message: "Only hosts can access this API",
      });
    }

    // =====================================================
    // STEP 2 - VALIDATE QUERY
    // =====================================================

    const validation =
      hostSummaryQuerySchema.safeParse(req.query);

    if (!validation.success) {
      return res.status(400).json({
        success: false,

        message: "Validation failed",

        errors: validation.error.flatten()
          .fieldErrors,
      });
    }

    // =====================================================
    // STEP 3 - GET HOST SUMMARY
    // =====================================================

    const data = await getHostSummaryService(
      {
        id: partner.id,
        businessId: partner.businessId,
      },
      validation.data,
    );

    console.log("[HOST SUMMARY] Success:", {
      hostId: data.host.id,

      assignedEvents:
        data.business.assignedEventsCount,

      eventDateId:
        data.todayEvent?.eventDateId ?? null,

      duration: `${Date.now() - startTime}ms`,
    });

    // =====================================================
    // STEP 4 - SUCCESS RESPONSE
    // =====================================================

    return res.status(200).json({
      success: true,

      message: "Host summary fetched successfully",

      data,
    });
  } catch (error) {
    console.error(
      "[HOST SUMMARY] Error:",
      error,
    );

    if (error instanceof HostSummaryError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to fetch host summary",
    });
  }
};
