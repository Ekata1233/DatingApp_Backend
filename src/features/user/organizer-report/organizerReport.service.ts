import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ReportBody, ListQuery } from "./organizerReport.validation";
import { prisma } from "../../../prisma/prismaClient";

type Report = {
  id: string;
  businessId: string;
  reporterId: string;
  reason: string;
  description: string | null;
  status: "PENDING" | "RESOLVED";
  adminNote: string | null;
  reviewedById: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
};

// Parameterized SQL keeps the existing generated Prisma client usable until the manual migration.
export const createReportService = async (reporterId: string, businessId: string, body: ReportBody) => {
  const business = await prisma.businessDetails.findFirst({
    where: { id: businessId, status: "ACTIVE" }, select: { id: true },
  });
  if (!business) return null;
  const [report] = await prisma.$queryRaw<Pick<Report, "id" | "businessId" | "reason" | "status" | "createdAt">[]>`
    INSERT INTO organizer_reports (id, "reporterId", "businessId", reason, description)
    VALUES (${randomUUID()}::uuid, ${reporterId}::uuid, ${businessId}::uuid, ${body.reason}, ${body.description ?? null})
    ON CONFLICT ("reporterId", "businessId", "isOpen") DO NOTHING
    RETURNING id, "businessId", reason, status, "createdAt"`;
  return report;
};

export const listReportsService = async (query: ListQuery) => {
  const { page, limit, businessId, status } = query;
  const where = Prisma.sql`WHERE TRUE
    ${businessId ? Prisma.sql`AND r."businessId" = ${businessId}::uuid` : Prisma.empty}
    ${status ? Prisma.sql`AND r.status = ${status}::"ReportStatus"` : Prisma.empty}`;
  const [[{ total }], items] = await prisma.$transaction([
    prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total FROM organizer_reports r ${where}`,
    prisma.$queryRaw<Report[]>`
      SELECT r.id, r."businessId", r."reporterId", r.reason, r.description, r.status,
             r."adminNote", r."reviewedById", r."resolvedAt", r."createdAt",
             u.full_name AS "reporterName", COALESCE(b."brandName", b."tradeName", b."legalName") AS "organizerName"
      FROM organizer_reports r JOIN users u ON u.id = r."reporterId"
      JOIN business_details b ON b.id = r."businessId"
      ${where} ORDER BY r."createdAt" DESC, r.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
  ], { isolationLevel: "RepeatableRead" });
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const resolveReportService = async (id: string, note: string) => {
  const [report] = await prisma.$queryRaw<Report[]>`
    UPDATE organizer_reports SET status = 'RESOLVED', "isOpen" = NULL,
      "reviewedById" = NULL, "adminNote" = ${note}, "resolvedAt" = CURRENT_TIMESTAMP
    WHERE id = ${id}::uuid AND status = 'PENDING'
    RETURNING *`;
  if (report) return report;
  const [existing] = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM organizer_reports WHERE id = ${id}::uuid`;
  return existing ? null : undefined;
};
