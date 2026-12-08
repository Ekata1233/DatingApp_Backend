import {
  Request,
  Response,
} from "express";

import { ZodError } from "zod";

import {
  getAllOrganizerAttentionsService,
  getOrganizerAttentionSummaryService,
  dismissOrganizerAttentionService,
} from "./organizerAttention.service";

import {
  getOrganizerAttentionsQuerySchema,
  organizerAttentionParamsSchema,
  organizerAttentionSummaryQuerySchema,
} from "./organizerAttention.validation";

import {
  OrganizerAttentionContext,
  OrganizerAttentionServiceError,
} from "./organizerAttention.types";

// ==========================================
// AUTHENTICATED ORGANIZER REQUEST
// ==========================================

type OrganizerRequest = Request & {
  partner?: {
    id: string;
    role: string;
    businessId?: string | null;
  };
};

// ==========================================
// GET ORGANIZER CONTEXT
// ==========================================

const getOrganizer = (
  req: Request,
): OrganizerAttentionContext => {
  const partner = (req as OrganizerRequest).partner;

  if (!partner?.id) {
    throw new OrganizerAttentionServiceError(
      "Unauthorized access",
      401,
    );
  }

  if (partner.role !== "ORGANIZER") {
    throw new OrganizerAttentionServiceError(
      "Only organizers can access this resource",
      403,
    );
  }

  if (!partner.businessId) {
    throw new OrganizerAttentionServiceError(
      "Organizer business not found",
      403,
    );
  }

  return {
    partnerId: partner.id,
    businessId: partner.businessId,
  };
};

// ==========================================
// COMMON ERROR HANDLER
// ==========================================

const handleAttentionError = (
  error: unknown,
  res: Response,
) => {
  if (error instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: error.flatten().fieldErrors,
    });
  }

  if (
    error instanceof OrganizerAttentionServiceError
  ) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error(
    "[ORGANIZER ATTENTION ERROR]",
    error,
  );

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
};

// ==========================================
// GET ALL ORGANIZER ATTENTIONS
// ==========================================

export const getAllOrganizerAttentionsController = async (
  req: Request,
  res: Response,
) => {
  try {
    const organizer = getOrganizer(req);

    const query =
      getOrganizerAttentionsQuerySchema.parse(req.query);

    const data = await getAllOrganizerAttentionsService({
      partnerId: organizer.partnerId,
      businessId: organizer.businessId,

      ...query,
    });

    return res.status(200).json({
      success: true,
      message: "Attention items fetched successfully",
      data,
    });
  } catch (error) {
    return handleAttentionError(error, res);
  }
};

// ==========================================
// GET ORGANIZER ATTENTION SUMMARY
// ==========================================

export const getOrganizerAttentionSummaryController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const organizer = getOrganizer(req);

      const query =
        organizerAttentionSummaryQuerySchema.parse(
          req.query,
        );

      const data =
        await getOrganizerAttentionSummaryService({
          partnerId: organizer.partnerId,
          businessId: organizer.businessId,

          limit: query.limit,
        });

      return res.status(200).json({
        success: true,
        message: "Attention summary fetched successfully",
        data,
      });
    } catch (error) {
      return handleAttentionError(error, res);
    }
  };



// ==========================================
// DISMISS ORGANIZER ATTENTION
// ==========================================

export const dismissOrganizerAttentionController = async (
  req: Request,
  res: Response,
) => {
  try {
    const organizer = getOrganizer(req);

    const { attentionId } =
      organizerAttentionParamsSchema.parse(req.params);

    const data = await dismissOrganizerAttentionService({
      attentionId,

      partnerId: organizer.partnerId,
      businessId: organizer.businessId,
    });

    return res.status(200).json({
      success: true,
      message: "Attention item dismissed successfully",
      data,
    });
  } catch (error) {
    return handleAttentionError(error, res);
  }
};