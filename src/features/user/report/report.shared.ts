import { Prisma, ReportStatus } from "@prisma/client";
import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { prisma } from "../../../prisma/prismaClient";

// Keep the public vocabulary independent of the existing database enum.
export const legacyStatus = {
  PENDING: ReportStatus.PENDING,
  UNDER_REVIEW: ReportStatus.UNDER_REVIEW,
  VERIFIED: ReportStatus.RESOLVED,
  REJECTED: ReportStatus.DISMISSED,
};

export const publicStatus = {
  VERIFIED: "VERIFIED",
  REJECTED: "REJECTED",
  PENDING: "PENDING",
  UNDER_REVIEW: "UNDER_REVIEW",
  RESOLVED: "VERIFIED",
  DISMISSED: "REJECTED",
} as const;

export const reportFields = {
  id: true, reporterId: true, reportedId: true, reason: true,
  description: true, status: true, createdAt: true, updatedAt: true,
} as const;

export const profileFields = {
  id: true, full_name: true,
  photos: { orderBy: { order: "asc" }, take: 1, select: { media_url: true } },
} as const;

export function profile(user: {
  id: string; full_name: string | null; photos: { media_url: string | null }[];
}) {
  return { id: user.id, fullName: user.full_name, photo: user.photos[0]?.media_url ?? null };
}

// The configured database may still predate migration 20261217074307.
export async function hasReportFlag(db: Prisma.TransactionClient = prisma) {
  const [row] = await db.$queryRaw<{ present: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'UserReport'
        AND column_name = 'alsoBlock'
    ) AS present`;
  return row.present;
}

type ReportRow = { id: string; reason?: string; alsoBlock?: boolean };

// Prisma cannot decode pre-migration free text as UserReportReason.
// Fetch the original text and block state together for just the requested rows.
export async function reportDetails(rows: ReportRow[]) {
  const legacy = rows.filter(row => row.alsoBlock === undefined);
  const details = legacy.length
    ? await prisma.$queryRaw<{ id: string; reason: string; alsoBlock: boolean }[]>`
        SELECT r.id, r.reason::text AS reason, EXISTS (
          SELECT 1 FROM "UserBlock" b
          WHERE b."blockerId" = r."reporterId" AND b."blockedId" = r."reportedId"
        ) AS "alsoBlock"
        FROM "UserReport" r
        WHERE r.id IN (${Prisma.join(legacy.map(row => Prisma.sql`${row.id}::uuid`))})`
    : [];
  const byId = new Map(details.map(row => [row.id, row]));
  return (row: ReportRow) => {
    const source = byId.get(row.id) ?? row;
    return { reason: source.reason, alsoBlock: source.alsoBlock };
  };
}

export class ReportError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const reportErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ZodError) {
    res.status(400).json({ success: false, message: error.issues[0].message, errors: error.issues });
  } else if (error instanceof ReportError) {
    res.status(error.status).json({ success: false, message: error.message });
  } else {
    console.error("Report request failed", error);
    res.status(500).json({ success: false, message: "Report request failed" });
  }
};

export const demographicFields = {
  gender: true, birth_date: true, profile: { select: { city: true } },
} as const;

export function demographics(user: {
  gender: string | null; birth_date: Date | null; profile: { city: string | null } | null;
}, today = new Date()) {
  const birth = user.birth_date;
  let age = null;
  if (birth) {
    age = today.getUTCFullYear() - birth.getUTCFullYear();
    if (today.getUTCMonth() < birth.getUTCMonth() ||
        (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())) {
      age--;
    }
  }
  return { gender: user.gender, age, city: user.profile?.city ?? null };
}
