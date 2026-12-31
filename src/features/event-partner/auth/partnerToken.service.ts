import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import type { PartnerRole } from "../../../types/partnerAuth.types";

export function getJwtSecret() {
  const secret = process.env.PARTNER_JWT_SECRET;
  if (!secret) throw new Error("PARTNER_JWT_SECRET is not configured");
  return secret;
}

export function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newRefreshToken() {
  const refreshToken = randomBytes(64).toString("hex");
  return { refreshToken, refreshTokenHash: digest(refreshToken) };
}

export const clearedRefresh = {
  refreshTokenHash: null,
  refreshTokenExpiresAt: null,
  refreshRole: null,
  refreshBusinessId: null,
};

export function sessionExpiry() {
  const days = Number(process.env.PARTNER_REFRESH_TOKEN_DAYS ?? 30);
  const date = new Date(Date.now() + days * 86400000);
  if (!Number.isSafeInteger(days) || days < 1 || !Number.isFinite(date.getTime())) {
    throw new Error("Invalid PARTNER_REFRESH_TOKEN_DAYS");
  }
  return date;
}

export class InvalidPartnerRefresh extends Error {}

export function issueAccess(
  partnerId: string, sessionId: string, expires: Date | null,
  role?: PartnerRole, businessId?: string,
) {
  const iat = Math.floor(Date.now() / 1000);
  const legacySeconds = 30 * 86400;
  const ttl = expires ? Number(process.env.PARTNER_ACCESS_TOKEN_SECONDS ?? 900) : legacySeconds;
  if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > legacySeconds) {
    throw new Error("Invalid PARTNER_ACCESS_TOKEN_SECONDS");
  }
  const exp = expires ? Math.min(iat + ttl, Math.floor(expires.getTime() / 1000)) : iat + ttl;
  if (exp <= iat) throw new InvalidPartnerRefresh("Session expired");
  const token = jwt.sign(
    { partnerId, sessionId, tokenType: "PARTNER", role, businessId, iat, exp },
    getJwtSecret(), { algorithm: "HS256" },
  );
  return {
    token,
    ...(expires && { accessToken: token, expiresIn: exp - iat, refreshTokenExpiresAt: expires }),
  };
}
