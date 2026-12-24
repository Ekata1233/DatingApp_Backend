import { randomUUID } from "node:crypto";
import { AccountStatus, Prisma, UserReportReason } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import { CreateReportInput } from "./report.validation";
import {
  demographics, demographicFields, reportDetails, hasReportFlag, profile, profileFields, publicStatus, ReportError, reportFields,
} from "./report.shared";

export async function createUserReportService(reporterId: string, input: CreateReportInput) {
  const { reportedId, reason, description, alsoBlock } = input;
  if (reporterId.toLowerCase() === reportedId.toLowerCase()) {
    throw new ReportError(400, "You cannot report yourself");
  }

  try {
    return await prisma.$transaction(async tx => {
      const user = await tx.user.findUnique({ where: { id: reportedId }, select: { id: true } });
      if (!user) throw new ReportError(404, "User not found");

      const modern = await hasReportFlag(tx);
      const data = { reporterId, reportedId, reason, description: description || null };
      const report = modern
        ? await tx.userReport.create({
            data: { ...data, alsoBlock },
            select: reportFields,
          })
        : await insertLegacyReport(tx, data);
      const pair = { blockerId: reporterId, blockedId: reportedId };
      if (alsoBlock) {
        await tx.userBlock.createMany({ data: [pair], skipDuplicates: true });
      }
      const blocked = modern ? alsoBlock : alsoBlock || !!(await tx.userBlock.findUnique({
        where: { blockerId_blockedId: pair }, select: { id: true },
      }));
      return { ...report, status: publicStatus[report.status], alsoBlock: blocked };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ReportError(409, "You have already reported this user");
    }
    throw error;
  }
}

// The generated enum cast cannot run on the pre-migration varchar column.
async function insertLegacyReport(
  tx: Prisma.TransactionClient,
  data: { reporterId: string; reportedId: string; reason: string; description: string | null },
) {
  type Row = Prisma.UserReportGetPayload<{ select: typeof reportFields }>;
  const [row] = await tx.$queryRaw<Row[]>`
    INSERT INTO "UserReport" ("id", "reporterId", "reportedId", "reason", "description", "updatedAt")
    VALUES (${randomUUID()}::uuid, ${data.reporterId}::uuid, ${data.reportedId}::uuid,
            ${data.reason}, ${data.description}, CURRENT_TIMESTAMP)
    ON CONFLICT ("reporterId", "reportedId") DO NOTHING
    RETURNING "id", "reporterId", "reportedId", "reason", "description",
              "status"::text AS "status", "createdAt", "updatedAt"`;
  if (!row) throw new ReportError(409, "You have already reported this user");
  return row;
}

async function ownReports(reporterId: string, id?: string) {
  const modern = await hasReportFlag();
  const rows = await prisma.userReport.findMany({
    where: { reporterId, id },
    select: { ...reportFields, reason: modern, alsoBlock: modern, reportedUser: { select: profileFields } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const details = await reportDetails(rows);
  return rows.map(row => ({
    id: row.id, reportedId: row.reportedId,
    description: row.description,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
    status: publicStatus[row.status], ...details(row),
    reportedUser: profile(row.reportedUser),
  }));
}

export const getMyReportsService = (userId: string) => ownReports(userId);

export async function getMyReportByIdService(userId: string, reportId: string) {
  const [report] = await ownReports(userId, reportId);
  if (!report) throw new ReportError(404, "Report not found");
  return report;
}

const BLOCK_THRESHOLD = 7;

async function blockForVerifiedReports(reportedId: string) {
  // The deployed client must support reading blocked accounts before we write one.
  if (!("BLOCKED" in AccountStatus)) {
    console.error("[Reports] Cannot block account until AccountStatus supports BLOCKED");
    return;
  }

  // Recheck the threshold at write time and preserve existing blocks and deletions.
  await prisma.$executeRaw`
    UPDATE "users"
    SET "account_status" = 'BLOCKED', "blocked_at" = CURRENT_TIMESTAMP,
        "blocked_reason" = ${`Automatically blocked after ${BLOCK_THRESHOLD} or more verified user reports.`},
        "updated_at" = CURRENT_TIMESTAMP
    WHERE "id" = ${reportedId}::uuid
      AND "deleted_at" IS NULL AND "account_status" IN ('ACTIVE', 'PAUSED')
      AND (SELECT COUNT(*) FROM "UserReport"
           WHERE "reportedId" = ${reportedId}::uuid AND "status" = 'VERIFIED') >= ${BLOCK_THRESHOLD}`;
}

export async function getReceivedReportsService(reportedId: string, page: number, limit: number) {
  const modern = await hasReportFlag();
  const verifiedWhere = { reportedId, status: "VERIFIED" } as const;
  // Reporter and reason summaries include all statuses.
  const reasonGroups = prisma.$queryRaw<{ reason: string; count: number }[]>`
    SELECT reason::text AS reason, COUNT(*)::int AS count
    FROM "UserReport"
    WHERE "reportedId" = ${reportedId}::uuid
    GROUP BY reason`;
  const [rows, total, totalVerified, groups] = await prisma.$transaction([
    prisma.userReport.findMany({
      where: verifiedWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit, take: limit,
      select: {
        id: true, status: true, description: true, createdAt: true, reason: modern, alsoBlock: modern,
        reporter: { select: demographicFields },
      },
    }),
    prisma.userReport.count({ where: { reportedId } }),
    prisma.userReport.count({ where: verifiedWhere }),
    reasonGroups,
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  if (totalVerified >= BLOCK_THRESHOLD) await blockForVerifiedReports(reportedId);
  const reasonCounts: Record<UserReportReason, number> = {
    FINANCIAL_FRAUD: 0, FAKE_IDENTITY: 0, EMOTIONAL_FRAUD: 0, HARASSMENT: 0, SUSPICIOUS: 0,
  };
  for (const { reason, count } of groups) {
    const key = reason.trim().toUpperCase().replace(/\s+/g, "_");
    const category = key === "INAPPROPRIATE_MESSAGES" ? "HARASSMENT"
      : key === "FAKE_PROFILE_OR_CATFISHING" ? "FAKE_IDENTITY" : key;
    if (Object.prototype.hasOwnProperty.call(reasonCounts, category)) {
      reasonCounts[category as UserReportReason] += count;
    }
  }
  const details = await reportDetails(rows);
  return {
    // UserReport enforces one report per (reporterId, reportedId).
    totalReporters: total,
    totalVerified, tag: totalVerified < 5 ? "CLEAN" : "BE_CAREFUL", reasonCounts,
    count: rows.length,
    pagination: { page, limit, total: totalVerified, totalPages: Math.ceil(totalVerified / limit) },
    data: rows.map(row => {
      const reporter = demographics(row.reporter);
      return {
        reporter,
        ...reporter,
        status: row.status,
        reason: details(row).reason,
        description: row.description,
        createdAt: row.createdAt,
        reportedAt: row.createdAt,
      };
    }),
  };
}
