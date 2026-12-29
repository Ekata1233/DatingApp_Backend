import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../../../prisma/prismaClient";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

export function getSessionExpiry(supportsRefresh: boolean) {
  const now = Date.now();
  if (!supportsRefresh) return new Date(now + SESSION_SECONDS * 1000);

  const days = Number(process.env.MOBILE_REFRESH_TOKEN_DAYS ?? 30);
  const expiry = new Date(now + days * 86_400_000);
  if (!Number.isSafeInteger(days) || days < 1 || !Number.isFinite(expiry.getTime())) {
    throw new Error("Invalid MOBILE_REFRESH_TOKEN_DAYS");
  }
  return expiry;
}

export function createRefreshToken() {
  const refreshToken = randomBytes(64).toString("hex");
  return { refreshToken, refreshTokenHash: digest(refreshToken) };
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function issueTokens(
  session: { id: string; userId: string; expiresAt: Date },
  refreshToken: string,
  supportsRefresh: boolean,
) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not configured");
  const ttl = supportsRefresh
    ? Number(process.env.MOBILE_ACCESS_TOKEN_SECONDS ?? 900)
    : SESSION_SECONDS;
  if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > SESSION_SECONDS) {
    throw new Error("Invalid MOBILE_ACCESS_TOKEN_SECONDS");
  }

  // Rotation never extends the original session.
  const now = Math.floor(Date.now() / 1000);
  const exp = Math.min(now + ttl, Math.floor(session.expiresAt.getTime() / 1000));
  if (exp <= now) throw new InvalidRefreshTokenError();
  const accessToken = jwt.sign(
    { userId: session.userId, sessionId: session.id, iat: now, exp },
    secret,
    { algorithm: "HS256", jwtid: randomBytes(16).toString("hex") },
  );
  return {
    token: accessToken,
    accessToken,
    refreshToken,
    expiresIn: exp - now,
    refreshTokenExpiresAt: session.expiresAt,
  };
}

export class InvalidRefreshTokenError extends Error {}

export async function refreshTokenService(token: unknown) {
  if (typeof token !== "string" || !/^[a-f0-9]{128}$/.test(token)) {
    throw new InvalidRefreshTokenError();
  }
  const refreshTokenHash = digest(token);
  return prisma.$transaction(async (tx) => {
    const session = await tx.userSession.findUnique({
      where: { refreshTokenHash },
      select: { id: true, userId: true, expiresAt: true },
    });
    if (!session) throw new InvalidRefreshTokenError();

    const next = createRefreshToken();
    // A concurrent refresh, logout or new login invalidates this comparison.
    const rotated = await tx.userSession.updateMany({
      where: {
        id: session.id,
        refreshTokenHash,
        isActive: true,
        expiresAt: { gt: new Date() },
        user: { deleted_at: null, account_status: { in: ["ACTIVE", "PAUSED"] } },
      },
      data: { refreshTokenHash: next.refreshTokenHash },
    });
    if (rotated.count !== 1) throw new InvalidRefreshTokenError();
    return issueTokens(session, next.refreshToken, true);
  });
}
