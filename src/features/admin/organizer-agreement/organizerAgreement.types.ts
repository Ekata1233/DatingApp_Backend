import type {
  OrganizerAgreementStatus,
  AgreementSigningMethod,
} from "@prisma/client";

// ==========================================
// GET ALL AGREEMENTS
// ==========================================

export interface GetOrganizerAgreementsInput {
  page: number;
  limit: number;
  status?: OrganizerAgreementStatus;
  signingMethod?: AgreementSigningMethod;
  search?: string;
}

// ==========================================
// REVIEW STATUS
// ==========================================

export type AgreementReviewStatus =
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED";

// ==========================================
// VERIFICATION CHECKLIST
// ==========================================

export interface AgreementVerificationChecks {
  businessDetailsVerified: boolean;
  documentContentVerified: boolean;
  signatureVerified: boolean;
  signatoryVerified: boolean;
  stampDutyVerified: boolean;
}

// ==========================================
// REVIEW AGREEMENT
// ==========================================

export interface ReviewOrganizerAgreementInput {
  agreementId: string;
 adminId: string | null;
  status: AgreementReviewStatus;
  rejectionReason?: string;
  adminRemarks?: string;
  verificationChecks?: AgreementVerificationChecks;
}