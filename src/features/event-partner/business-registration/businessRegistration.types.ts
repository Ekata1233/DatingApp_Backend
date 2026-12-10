import { z } from "zod";

import {
  submitRegistrationDocumentSchema,
  getRegistrationDocumentsQuerySchema,
} from "./businessRegistration.validation";

// ==========================================
// INPUT TYPES
// ==========================================

export type SubmitRegistrationDocumentInput =
  z.infer<typeof submitRegistrationDocumentSchema>;

export type GetRegistrationDocumentsQuery =
  z.infer<typeof getRegistrationDocumentsQuerySchema>;

// ==========================================
// ORGANIZER IDENTITY
// ==========================================

export interface RegistrationOrganizer {
  partnerId: string;
  businessId: string;
}

// ==========================================
// UPLOADED DOCUMENT
// ==========================================

export interface UploadedRegistrationDocument {
  documentKey: string;
  documentName: string;
  documentSize: number;
}

// ==========================================
// SERVICE ERROR
// ==========================================

export class BusinessRegistrationError extends Error {
  public readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number = 400,
  ) {
    super(message);

    this.name = "BusinessRegistrationError";
    this.statusCode = statusCode;
  }
}