import { z } from "zod";

import {
  getAllOrganizersQuerySchema,
} from "./organizer.validation";

// ==========================================
// GET ALL ORGANIZERS QUERY
// ==========================================

export type GetAllOrganizersQuery = z.infer<
  typeof getAllOrganizersQuerySchema
>;

// ==========================================
// ORGANIZER SORT TYPE
// ==========================================

export type OrganizerSortBy =
  GetAllOrganizersQuery["sortBy"];

// ==========================================
// CUSTOM SERVICE ERROR
// ==========================================

export class OrganizerServiceError extends Error {
  public readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number = 400,
  ) {
    super(message);

    this.name = "OrganizerServiceError";

    this.statusCode = statusCode;
  }
}