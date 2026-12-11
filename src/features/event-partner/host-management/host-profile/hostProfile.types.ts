import { z } from "zod";

import {
  updateHostProfileSchema,
} from "./hostProfile.validation";

// ==========================================
// UPDATE HOST PROFILE INPUT
// ==========================================

export type UpdateHostProfileInput = z.infer<
  typeof updateHostProfileSchema
>;

// ==========================================
// HOST PROFILE AUTH INPUT
// ==========================================

export interface HostProfileAuthInput {
  partnerId: string;
  businessId: string;
}

// ==========================================
// UPDATE HOST PROFILE SERVICE INPUT
// ==========================================

export type HostProfileImage = { data: Buffer; extension: "jpg" | "png" };

export interface UpdateHostProfileServiceInput
  extends HostProfileAuthInput {
  data: UpdateHostProfileInput;
  photo?: HostProfileImage;
  portfolioImages: HostProfileImage[];
}

// ==========================================
// HOST PROFILE SERVICE ERROR
// ==========================================

export class HostProfileServiceError extends Error {
  public readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number = 400,
  ) {
    super(message);

    this.name = "HostProfileServiceError";
    this.statusCode = statusCode;
  }
}
