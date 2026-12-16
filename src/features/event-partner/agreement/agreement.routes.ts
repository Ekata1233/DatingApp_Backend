import {
  Router,
  Request,
  Response,
  NextFunction,
} from "express";

import multer from "multer";



import {
  MAX_AGREEMENT_FILE_SIZE,
} from "./agreement.types";

import {
  getOrganizerAgreementController,
  generateOrganizerAgreementController,
  downloadOrganizerAgreementController,
  submitOrganizerAgreementController,
  getOrganizerAgreementStatusController,
} from "./agreement.controller";
import { partnerAuthMiddleware } from "../../../middleware/partnerAuth.middleware";

const router = Router();

// ==========================================
// PDF UPLOAD CONFIGURATION
// ==========================================

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize:
      MAX_AGREEMENT_FILE_SIZE,

    files: 1,

    fields: 4,

    fieldSize: 1024,
  },

  fileFilter: (
    req,
    file,
    cb,
  ) => {
    if (
      file.mimetype !==
      "application/pdf"
    ) {
      return cb(
        new Error(
          "Only PDF files are allowed",
        ),
      );
    }

    return cb(null, true);
  },
});

// ==========================================
// UPLOAD ERROR HANDLER
// ==========================================

// ==========================================
// UPLOAD ERROR HANDLER
// ==========================================

const uploadSignedAgreement = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  console.log("========== AGREEMENT UPLOAD ==========");

  console.log("Content-Type:", req.headers["content-type"]);

  console.log("Content-Length:", req.headers["content-length"]);

  console.log("Readable Ended:", req.readableEnded);

  console.log("Readable:", req.readable);

  console.log("Request Complete:", req.complete);

  if (!req.is("multipart/form-data")) {
    res.status(400).json({
      success: false,
      message: "Content-Type must be multipart/form-data",
    });

    return;
  }

  if (req.readableEnded) {
    console.error("Request stream already consumed");

    res.status(400).json({
      success: false,
      message: "Upload request stream already consumed",
    });

    return;
  }

  upload.single("signedAgreement")(
    req,
    res,
    (error) => {
      if (error) {
        console.error("Multer Error:", error);

        res.status(400).json({
          success: false,

          message:
            error.code === "LIMIT_FILE_SIZE"
              ? "PDF must not exceed 10 MB"
              : error.message || "PDF upload failed",
        });

        return;
      }

      console.log("PDF Upload Successful");

      console.log("Request Body:", req.body);

      console.log("Uploaded File:", {
        fieldname: req.file?.fieldname,
        originalname: req.file?.originalname,
        mimetype: req.file?.mimetype,
        size: req.file?.size,
      });

      next();
    },
  );
};

// ==========================================
// ORGANIZER ROLE CHECK
// ==========================================

const requireOrganizer = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const partner = (
    req as Request & {
      partner?: {
        role: string;
      };
    }
  ).partner;

  if (partner?.role !== "ORGANIZER") {
    return res.status(403).json({
      success: false,
      message:
        "Organizer access required",
    });
  }

  next();
};

// ==========================================
// AUTHENTICATION
// ==========================================

router.use(
  "/agreement",
  partnerAuthMiddleware,
  requireOrganizer,
);

// ==========================================
// GET AGREEMENT
// ==========================================

router.get(
  "/agreement/get",
  getOrganizerAgreementController,
);

// ==========================================
// GENERATE AGREEMENT
// ==========================================

router.post(
  "/agreement/generate",
  generateOrganizerAgreementController,
);

// ==========================================
// DOWNLOAD AGREEMENT
// ==========================================

router.get(
  "/agreement/download",
  downloadOrganizerAgreementController,
);

// ==========================================
// SUBMIT SIGNED AGREEMENT
// ==========================================

router.post(
  "/agreement/submit",
  uploadSignedAgreement,
  submitOrganizerAgreementController,
);

// ==========================================
// GET AGREEMENT STATUS
// ==========================================

router.get(
  "/agreement/status",
  getOrganizerAgreementStatusController,
);

export default router;
