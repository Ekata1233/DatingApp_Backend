import type {
  PartnerSupportContactType,
} from "@prisma/client";

// ==========================================
// CREATE SUPPORT CONTACT INPUT
// ==========================================

export interface CreateSupportContactInput {
  type: PartnerSupportContactType;
  title: string;
  contactName?: string | null;
  phoneNumber: string;
  countryCode?: string;
  availableDays?: string | null;
  availableTime?: string | null;
  description?: string | null;
  is24x7?: boolean;
  isActive?: boolean;
  sortOrder?: number;
}

// ==========================================
// UPDATE SUPPORT CONTACT INPUT
// ==========================================

export type UpdateSupportContactInput =
  Partial<CreateSupportContactInput>;

// ==========================================
// GET ALL SUPPORT CONTACTS INPUT
// ==========================================

export interface GetSupportContactsInput {
  type?: PartnerSupportContactType;
  isActive?: boolean;
}

// ==========================================
// CUSTOM ERROR
// ==========================================

export class SupportContactError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "SupportContactError";
  }
}