import type {
  AgreementSigningMethod,
} from "@prisma/client";

// ==========================================
// CONSTANTS
// ==========================================

export const PARTNER_AGREEMENT_KEY =
  "WELVORS_PARTNER_AGREEMENT";

export const MAX_AGREEMENT_FILE_SIZE =
  10 * 1024 * 1024;

// ==========================================
// ORGANIZER IDENTITY
// ==========================================

export interface AgreementIdentity {
  partnerId: string;
  businessId: string;
}

// ==========================================
// SUBMIT AGREEMENT INPUT
// ==========================================

export interface SubmitAgreementInput
  extends AgreementIdentity {
  signingMethod: AgreementSigningMethod;
  signatoryName: string;
  designation: string;
  hasAcceptedAgreement: boolean;
  file: Express.Multer.File;
}

// ==========================================
// PDF UPLOAD RESULT
// ==========================================

export interface AgreementUploadResult {
  fileId: string;
  url: string;
  hash: string;
}

// ==========================================
// SERVICE ERROR
// ==========================================

export class AgreementError extends Error {
  constructor(
    message: string,
    public statusCode: number = 400,
  ) {
    super(message);

    this.name = "AgreementError";
  }
}