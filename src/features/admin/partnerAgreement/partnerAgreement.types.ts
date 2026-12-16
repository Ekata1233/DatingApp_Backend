// ==========================================
// AGREEMENT KEY
// ==========================================

export const PARTNER_AGREEMENT_KEY =
  "WELVORS_PARTNER_AGREEMENT";

// ==========================================
// CREATE OR UPDATE INPUT
// ==========================================

export interface SavePartnerAgreementInput {
  title?: string;
  content?: string;
  isActive?: boolean;
}

// ==========================================
// AGREEMENT ERROR
// ==========================================

export class PartnerAgreementError extends Error {
  constructor(
    message: string,
    public statusCode: number = 400,
  ) {
    super(message);

    this.name = "PartnerAgreementError";
  }
}