import { z } from "zod";

import {
  getAdminRegistrationDocumentsQuerySchema,
  reviewRegistrationDocumentSchema,
} from "./adminBusinessRegistration.validation";

// ==========================================
// ADMIN LIST QUERY
// ==========================================

export type GetAdminRegistrationDocumentsQuery =
  z.infer<
    typeof getAdminRegistrationDocumentsQuerySchema
  >;

// ==========================================
// ADMIN REVIEW INPUT
// ==========================================

export type ReviewRegistrationDocumentInput =
  z.infer<
    typeof reviewRegistrationDocumentSchema
  >;