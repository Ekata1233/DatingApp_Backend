import { Request, Response } from "express";
import { z } from "zod";

import {
  verifyCheckInService,
  CheckInError,
  confirmCheckInService,
  checkOutService,
  getCheckInGuestsService,
  getCheckInSummaryService,
} from "./check-in.service";

// ==========================================
// REQUEST VALIDATION
// ==========================================

const eventParamsSchema = z.object({
  eventId: z.string().uuid(),
});

const verifyEventParamsSchema = eventParamsSchema.partial();

const eventDateIdSchema = z.string().uuid();
const qrTicketSchema = z.object({
  method: z.literal("QR"),
  qrToken: z.string().trim().min(1).max(2048),
});
const manualTicketSchema = z.object({
  method: z.literal("MANUAL"),
  ticketId: z.string().trim().min(1).max(50),
});

const verifyCheckInSchema = z.discriminatedUnion("method", [
  qrTicketSchema.extend({ eventDateId: eventDateIdSchema.optional() }),
  manualTicketSchema.extend({ eventDateId: eventDateIdSchema.optional() }),
]);

const checkOutSchema = z.discriminatedUnion("method", [
  qrTicketSchema.extend({ eventDateId: eventDateIdSchema }),
  manualTicketSchema.extend({ eventDateId: eventDateIdSchema }),
]);

export async function checkOutController(req: Request, res: Response) {
  try {
    const access = getCheckInPartner(req);
    const params = eventParamsSchema.safeParse(req.params);
    if (!params.success) {
      return res.status(400).json({ success: false, message: "Invalid event ID" });
    }

    const body = checkOutSchema.safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: body.error.flatten().fieldErrors,
      });
    }

    const data = await checkOutService({ ...access, ...params.data, ...body.data });
    return res.json({ success: true, message: "Guest checked out successfully", data });
  } catch (error) {
    return handleCheckInError(error, res, "Failed to check out guest");
  }
}

// ==========================================
// VERIFY CHECK-IN CONTROLLER
// ==========================================

export const verifyCheckInController = async (
  req: Request,
  res: Response
) => {
  try {
    // ==========================================
    // 1. GET AUTHENTICATED ORGANIZER
    // ==========================================

    const partner = (
      req as Request & {
        partner?: {
          id: string;
          role: string;
          businessId?: string;
          hostId?: string;
        };
      }
    ).partner;

    if (!partner?.id) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized access",
      });
    }

    if (partner.role !== "ORGANIZER" && (partner.role !== "HOST" || !partner.hostId)) {
      return res.status(403).json({
        success: false,
        message: "Check-in access required",
      });
    }

    if (!partner.businessId) {
      return res.status(403).json({
        success: false,
        message: "Business details not found",
      });
    }

    // ==========================================
    // 2. VALIDATE EVENT ID
    // ==========================================

    const parsedParams = verifyEventParamsSchema.safeParse(
      req.params
    );

    if (!parsedParams.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid event ID",
        errors: parsedParams.error.flatten().fieldErrors,
      });
    }

    // ==========================================
    // 3. VALIDATE REQUEST BODY
    // ==========================================

    const parsedBody = verifyCheckInSchema.safeParse(
      req.body
    );

    if (!parsedBody.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: parsedBody.error.flatten().fieldErrors,
      });
    }

    // ==========================================
    // 4. VERIFY TICKET
    // ==========================================

    const data = await verifyCheckInService({
      businessId: partner.businessId,
      hostId: partner.role === "HOST" ? partner.hostId : undefined,
      eventId: parsedParams.data.eventId,
      ...parsedBody.data,
    });

    // ==========================================
    // 5. SUCCESS RESPONSE
    // ==========================================

    return res.status(200).json({
      success: true,
      message: "Ticket verified successfully",
      data,
    });
  } catch (error) {
    // ==========================================
    // 6. HANDLE BUSINESS ERRORS
    // ==========================================

    if (error instanceof CheckInError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
    }

    // ==========================================
    // 7. HANDLE SERVER ERRORS
    // ==========================================

    console.error(
      "[VERIFY CHECK-IN] Unexpected error:",
      error instanceof Error ? error.name : "UnknownError"
    );

    return res.status(500).json({
      success: false,
      message: "Failed to verify ticket",
    });
  }
};


// ==========================================
// REQUEST TYPE
// ==========================================

type CheckInPartnerRequest = Request & {
  partner?: {
    id: string;
    role: string;
    businessId?: string;
    hostId?: string;
  };
};

// ==========================================
// VALIDATION SCHEMAS
// ==========================================

const checkInEventParamsSchema = z.object({
  eventId: z.string().uuid(),
});

const checkInSummaryQuerySchema = z.object({
  eventDateId: z.string().uuid(),
});

const checkInGuestsQuerySchema = z.object({
  eventDateId: z.string().uuid(),

  type: z
    .enum([
      "all",
      "checked_in",
      "pending",
    ])
    .default("all"),

  search: z
    .string()
    .trim()
    .max(100)
    .optional(),

  page: z.coerce
    .number()
    .int()
    .min(1)
    .default(1),

  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20),
});

const confirmCheckInBaseSchema = z.object({
  eventDateId: z.string().uuid(),

  ticketId: z
    .string()
    .trim()
    .min(1)
    .max(50),
});

const confirmCheckInBodySchema =
  z.discriminatedUnion("method", [
    confirmCheckInBaseSchema.extend({
      method: z.literal("QR"),

      qrToken: z
        .string()
        .trim()
        .min(1)
        .max(2048),
    }),

    confirmCheckInBaseSchema.extend({
      method: z.literal("MANUAL"),
    }),
  ]);

// ==========================================
// COMMON HELPER - GET ORGANIZER
// ==========================================

const getCheckInPartner = (
  req: Request
) => {
  const partner = (
    req as CheckInPartnerRequest
  ).partner;

  if (!partner?.id) {
    throw new CheckInError(
      401,
      "Unauthorized access",
      "UNAUTHORIZED"
    );
  }

  if (partner.role !== "ORGANIZER" && (partner.role !== "HOST" || !partner.hostId)) {
    throw new CheckInError(
      403,
      "Check-in access required",
      "FORBIDDEN"
    );
  }

  if (!partner.businessId) {
    throw new CheckInError(
      403,
      "Business details not found",
      "BUSINESS_NOT_FOUND"
    );
  }

  return {
    partnerId: partner.id,
    businessId: partner.businessId,
  hostId: partner.role === "HOST" ? partner.hostId : undefined,
  };
};

// ==========================================
// COMMON HELPER - ERROR RESPONSE
// ==========================================

const handleCheckInError = (
  error: unknown,
  res: Response,
  fallbackMessage: string
) => {
  if (error instanceof CheckInError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }

  console.error(
    "[CHECK-IN ERROR]",
    error instanceof Error
      ? error.name
      : "UnknownError"
  );

  return res.status(500).json({
    success: false,
    message: fallbackMessage,
  });
};

// ==========================================
// 1. GET CHECK-IN SUMMARY CONTROLLER
// ==========================================

export const getCheckInSummaryController =
  async (
    req: Request,
    res: Response
  ) => {
    try {
      console.log(
        "[CHECK-IN] Summary request received"
      );

      const access = getCheckInPartner(req);

      // Validate route parameters

      const parsedParams =
        checkInEventParamsSchema.safeParse(
          req.params
        );

      if (!parsedParams.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid event ID",

          errors:
            parsedParams.error.flatten()
              .fieldErrors,
        });
      }

      // Validate query parameters

      const parsedQuery =
        checkInSummaryQuerySchema.safeParse(
          req.query
        );

      if (!parsedQuery.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid query parameters",

          errors:
            parsedQuery.error.flatten()
              .fieldErrors,
        });
      }

      // Call service

      const data =
        await getCheckInSummaryService({
          ...access,

          eventId:
            parsedParams.data.eventId,

          eventDateId:
            parsedQuery.data.eventDateId,
        });

      return res.status(200).json({
        success: true,
        message:
          "Check-in summary fetched successfully",
        data,
      });
    } catch (error) {
      return handleCheckInError(
        error,
        res,
        "Failed to fetch check-in summary"
      );
    }
  };

// ==========================================
// 2. GET CHECK-IN GUESTS CONTROLLER
// ==========================================

export const getCheckInGuestsController =
  async (
    req: Request,
    res: Response
  ) => {
    try {
      console.log(
        "[CHECK-IN] Guest list request received"
      );

      const access = getCheckInPartner(req);

      // Validate route parameters

      const parsedParams =
        checkInEventParamsSchema.safeParse(
          req.params
        );

      if (!parsedParams.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid event ID",

          errors:
            parsedParams.error.flatten()
              .fieldErrors,
        });
      }

      // Validate query parameters

      const parsedQuery =
        checkInGuestsQuerySchema.safeParse(
          req.query
        );

      if (!parsedQuery.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid query parameters",

          errors:
            parsedQuery.error.flatten()
              .fieldErrors,
        });
      }

      // Call service

      const data =
        await getCheckInGuestsService({
          ...access,

          eventId:
            parsedParams.data.eventId,

          ...parsedQuery.data,
        });

      return res.status(200).json({
        success: true,
        message:
          "Check-in guest list fetched successfully",
        data,
      });
    } catch (error) {
      return handleCheckInError(
        error,
        res,
        "Failed to fetch check-in guest list"
      );
    }
  };

// ==========================================
// 3. CONFIRM CHECK-IN CONTROLLER
// ==========================================

export const confirmCheckInController =
  async (
    req: Request,
    res: Response
  ) => {
    try {
      console.log(
        "[CHECK-IN] Confirm request received"
      );

      const access = getCheckInPartner(req);

      // Validate route parameters

      const parsedParams =
        checkInEventParamsSchema.safeParse(
          req.params
        );

      if (!parsedParams.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid event ID",

          errors:
            parsedParams.error.flatten()
              .fieldErrors,
        });
      }

      // Validate request body

      const parsedBody =
        confirmCheckInBodySchema.safeParse(
          req.body
        );

      if (!parsedBody.success) {
        return res.status(400).json({
          success: false,
          message: "Validation failed",

          errors:
            parsedBody.error.flatten()
              .fieldErrors,
        });
      }

      // Call service

      const data =
        await confirmCheckInService({
          ...access,

          eventId:
            parsedParams.data.eventId,

          ...parsedBody.data,
        });

      return res.status(200).json({
        success: true,
        message:
          "Guest checked in successfully",
        data,
      });
    } catch (error) {
      return handleCheckInError(
        error,
        res,
        "Failed to confirm guest check-in"
      );
    }
  };
