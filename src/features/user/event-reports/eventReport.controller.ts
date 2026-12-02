import {
  Request,
  Response,
} from "express";

import { Prisma } from "@prisma/client";

import { ZodError } from "zod";

import { randomUUID } from "node:crypto";

import imagekit from "../../../utils/imagekit";

import {
  createEventReportSchema,
  getMyEventReportsSchema,
  reportEventIdSchema,
  reportIdSchema,
} from "./eventReport.validation";

import {
  getEventReportReasonsService,
  createEventReportService,
  getMyEventReportsService,
  getMyEventReportByIdService,
} from "./eventReport.service";

import {
  EventReportError,
} from "./eventReport.types";

// ==========================================
// AUTHENTICATED REQUEST
// ==========================================

type AuthenticatedRequest = Request & {
  user?: {
    id?: string;
    userId?: string;
  };
};

// ==========================================
// EVIDENCE IMAGE TYPES
// ==========================================

type EvidenceFile = {
  name?: string;
  originalname?: string;
  mimetype: string;
  size: number;
  buffer?: Buffer;
  data?: Buffer;
  truncated?: boolean;
};

type UploadedEvidenceImage = {
  url: string;
  fileId: string;
};

// ==========================================
// GET AUTHENTICATED USER ID
// ==========================================

const getAuthenticatedUserId = (
  req: Request,
): string => {
  const user =
    (req as AuthenticatedRequest).user;

  const userId =
    user?.userId ?? user?.id;

  if (!userId) {
    throw new EventReportError(
      "Authentication required",
      401,
    );
  }

  return userId;
};

// ==========================================
// GENERATE SIGNED EVIDENCE URLS
// ==========================================

const getSignedEvidencePhotos = (
  evidencePhotos: string[],
): string[] => {
  return evidencePhotos.map((url) =>
    imagekit.url({
      src: url,

      signed: true,

      expireSeconds: 300,
    }),
  );
};

// ==========================================
// FORMAT REPORT EVIDENCE
// ==========================================

const formatReportEvidence = <
  T extends { evidencePhotos: string[] },
>(
  report: T,
) => {
  return {
    ...report,

    evidencePhotos: getSignedEvidencePhotos(
      report.evidencePhotos,
    ),
  };
};

// ==========================================
// CLEANUP UPLOADED EVIDENCE
// ==========================================

const cleanupUploadedEvidence = async (
  uploadedImages: UploadedEvidenceImage[],
) => {
  await Promise.allSettled(
    uploadedImages.map(async (image) => {
      try {
        await imagekit.deleteFile(
          image.fileId,
        );
      } catch (error) {
        console.error(
          "[EVENT REPORT] Image cleanup failed:",
          image.fileId,
          error,
        );
      }
    }),
  );
};

// ==========================================
// ERROR HANDLER
// ==========================================

export const handleEventReportError = (
  error: unknown,
  res: Response,
) => {
  // ZOD VALIDATION ERROR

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

  // CUSTOM REPORT ERROR

  if (error instanceof EventReportError) {
    return res.status(error.statusCode).json({
      success: false,

      message: error.message,
    });
  }

  // PRISMA ERROR

  if (
    error instanceof
    Prisma.PrismaClientKnownRequestError
  ) {
    if (
      ["P2002", "P2003", "P2034"].includes(
        error.code,
      )
    ) {
      return res.status(409).json({
        success: false,

        message:
          "Report conflict. Please try again",
      });
    }

    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,

        message: "Report not found",
      });
    }
  }

  // UNKNOWN ERROR

  console.error(
    "[EVENT REPORT] Error:",
    error,
  );

  return res.status(500).json({
    success: false,

    message: "Internal server error",
  });
};

// ==========================================
// GET REPORT REASONS
// ==========================================

export const getEventReportReasonsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      const data =
        getEventReportReasonsService();

      return res.status(200).json({
        success: true,

        message:
          "Report reasons fetched successfully",

        data,
      });
    } catch (error) {
      return handleEventReportError(
        error,
        res,
      );
    }
  };

// ==========================================
// CREATE REPORT WITH SUPPORTING EVIDENCE
// ==========================================

export const createEventReportController =
  async (
    req: Request,
    res: Response,
  ) => {
    const uploadedImages:
      UploadedEvidenceImage[] = [];

    let databaseStarted = false;

    let reportSaved = false;

    try {
      // ======================================
      // STEP 1 - AUTHENTICATED USER
      // ======================================

      const userId =
        getAuthenticatedUserId(req);

      // ======================================
      // STEP 2 - VALIDATE EVENT ID
      // ======================================

      const eventId =
        reportEventIdSchema.parse(
          req.params.eventId,
        );

      // ======================================
      // STEP 3 - VALIDATE REQUEST BODY
      // ======================================

      const input =
        createEventReportSchema.parse(
          req.body,
        );

      // ======================================
      // STEP 4 - GET EVIDENCE IMAGES
      // ======================================

      const files = req.files as
        | Record<
            string,
            EvidenceFile | EvidenceFile[]
          >
        | undefined
        | null;

      // Reject unsupported file field names.

      if (
        files &&
        Object.keys(files).some(
          (key) => key !== "evidencePhotos",
        )
      ) {
        throw new EventReportError(
          "Use evidencePhotos as the image upload field",
          400,
        );
      }

      const evidenceFiles: EvidenceFile[] =
        files?.evidencePhotos
          ? Array.isArray(
              files.evidencePhotos,
            )
            ? files.evidencePhotos
            : [files.evidencePhotos]
          : [];

      // ======================================
      // STEP 5 - VALIDATE IMAGE COUNT
      // ======================================

      if (evidenceFiles.length > 5) {
        throw new EventReportError(
          "Maximum 5 evidence images are allowed",
          400,
        );
      }

      // ======================================
      // STEP 6 - VALIDATE ALL IMAGES
      // ======================================

      const allowedMimeTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/jpg",
      ];

      const maxImageSize =
        5 * 1024 * 1024;

      for (const image of evidenceFiles) {
        // Validate image MIME type.

        if (
          !allowedMimeTypes.includes(
            image.mimetype,
          )
        ) {
          throw new EventReportError(
            "Only jpg, jpeg, png and webp images are allowed",
            400,
          );
        }

        // Validate image size.

        if (
          image.truncated ||
          image.size > maxImageSize
        ) {
          throw new EventReportError(
            "Each image size must be less than or equal to 5 MB",
            413,
          );
        }

        // Validate image buffer.

        const buffer =
          image.buffer || image.data;

        if (
          !Buffer.isBuffer(buffer) ||
          !buffer.length
        ) {
          throw new EventReportError(
            "Invalid evidence image",
            400,
          );
        }

        if (buffer.length > maxImageSize) {
          throw new EventReportError(
            "Each image size must be less than or equal to 5 MB",
            413,
          );
        }
      }

      // ======================================
      // STEP 7 - UPLOAD IMAGES TO IMAGEKIT
      // ======================================

      for (const image of evidenceFiles) {
        const buffer =
          image.buffer || image.data;

        if (!buffer) {
          throw new EventReportError(
            "Invalid evidence image",
            400,
          );
        }

        const extension =
          image.mimetype === "image/png"
            ? "png"
            : image.mimetype === "image/webp"
              ? "webp"
              : "jpg";

        try {
          const uploadResponse =
            await imagekit.upload({
              file: buffer,

              fileName:
                `${Date.now()}-${randomUUID()}.${extension}`,

              folder:
                "/event-reports/evidence",

              useUniqueFileName: true,

              isPrivateFile: true,
            });

          uploadedImages.push({
            url: uploadResponse.url,

            fileId: uploadResponse.fileId,
          });
        } catch (uploadError) {
          console.error(
            "[EVENT REPORT] ImageKit upload failed:",
            uploadError,
          );

          throw new EventReportError(
            "Failed to upload supporting evidence",
            502,
          );
        }
      }

      // ======================================
      // STEP 8 - PREPARE EVIDENCE URLS
      // ======================================

      const evidencePhotos =
        uploadedImages.map(
          (image) => image.url,
        );

      // ======================================
      // STEP 9 - CREATE EVENT REPORT
      // ======================================

      databaseStarted = true;

      const data =
        await createEventReportService(
          userId,

          eventId,

          input,

          evidencePhotos,
        );

      reportSaved = true;

      // ======================================
      // STEP 10 - RETURN RESPONSE
      // ======================================

      return res.status(201).json({
        success: true,

        message:
          "Event reported successfully",

        data: formatReportEvidence(data),
      });
    } catch (error) {
      // ======================================
      // CLEANUP IMAGES IF REPORT CREATION FAILS
      // ======================================

      const knownDatabaseFailure =
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        [
          "P2002",
          "P2003",
          "P2025",
          "P2034",
        ].includes(error.code);

      const safeToCleanup =
        !databaseStarted ||
        error instanceof EventReportError ||
        knownDatabaseFailure;

      if (
        !reportSaved &&
        uploadedImages.length > 0
      ) {
        if (safeToCleanup) {
          await cleanupUploadedEvidence(
            uploadedImages,
          );
        } else {
          // Database commit outcome may be unknown.
          // Preserve files for reconciliation.

          console.error(
            "[EVENT REPORT] Evidence requires reconciliation:",
            uploadedImages.map(
              (image) => image.fileId,
            ),
          );
        }
      }

      return handleEventReportError(
        error,
        res,
      );
    }
  };

// ==========================================
// GET MY REPORTS WITH SUPPORTING EVIDENCE
// ==========================================

export const getMyEventReportsController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      // ======================================
      // STEP 1 - AUTHENTICATED USER
      // ======================================

      const userId =
        getAuthenticatedUserId(req);

      // ======================================
      // STEP 2 - VALIDATE QUERY PARAMETERS
      // ======================================

      const query =
        getMyEventReportsSchema.parse(
          req.query,
        );

      // ======================================
      // STEP 3 - GET USER REPORTS
      // ======================================

      const data =
        await getMyEventReportsService(
          userId,

          query,
        );

      // ======================================
      // STEP 4 - FORMAT EVIDENCE URLS
      // ======================================

      const items = data.items.map(
        (report) =>
          formatReportEvidence(report),
      );

      // ======================================
      // STEP 5 - RETURN RESPONSE
      // ======================================

      return res.status(200).json({
        success: true,

        message:
          "Event reports fetched successfully",

        data: {
          ...data,

          items,
        },
      });
    } catch (error) {
      return handleEventReportError(
        error,
        res,
      );
    }
  };

// ==========================================
// GET SINGLE REPORT WITH SUPPORTING EVIDENCE
// ==========================================

export const getMyEventReportByIdController =
  async (
    req: Request,
    res: Response,
  ) => {
    try {
      // ======================================
      // STEP 1 - AUTHENTICATED USER
      // ======================================

      const userId =
        getAuthenticatedUserId(req);

      // ======================================
      // STEP 2 - VALIDATE REPORT ID
      // ======================================

      const reportId =
        reportIdSchema.parse(
          req.params.reportId,
        );

      // ======================================
      // STEP 3 - GET REPORT DETAILS
      // ======================================

      const data =
        await getMyEventReportByIdService(
          userId,

          reportId,
        );

      // ======================================
      // STEP 4 - RETURN RESPONSE
      // ======================================

      return res.status(200).json({
        success: true,

        message:
          "Event report fetched successfully",

        data: formatReportEvidence(data),
      });
    } catch (error) {
      return handleEventReportError(
        error,
        res,
      );
    }
  };