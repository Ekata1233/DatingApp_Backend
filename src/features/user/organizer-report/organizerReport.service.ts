import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../prisma/prismaClient";

export const reportBody = z.object({
  reason: z.enum(["FRAUD", "HARASSMENT", "SAFETY_CONCERN", "MISLEADING_INFORMATION",
    "PAYMENT_ISSUE", "INAPPROPRIATE_BEHAVIOR", "SPAM", "OTHER"]),
  description: z.string().trim().min(1).max(2000).optional(),
}).strict().refine(v => v.reason !== "OTHER" || !!v.description, {
  message: "Describe the issue when selecting OTHER",
});

export const listQuery = z.object({
  status: z.enum(["PENDING", "RESOLVED"]).optional(),
  businessId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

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
export async function createReport(reporterId: string, businessId: string, body: z.infer<typeof reportBody>) {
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
}

export async function listReports(query: z.infer<typeof listQuery>) {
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
}

export async function resolveReport(id: string, employeeId: string, note: string) {
  const [report] = await prisma.$queryRaw<Report[]>`
    UPDATE organizer_reports SET status = 'RESOLVED', "isOpen" = NULL,
      "reviewedById" = ${employeeId}::uuid, "adminNote" = ${note}, "resolvedAt" = CURRENT_TIMESTAMP
    WHERE id = ${id}::uuid AND status = 'PENDING'
    RETURNING *`;
  if (report) return report;
  const [existing] = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM organizer_reports WHERE id = ${id}::uuid`;
  return existing ? null : undefined;
}
