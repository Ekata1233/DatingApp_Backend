import { Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import {
  reportDetails, profile, profileFields, publicStatus, ReportError, reportFields, legacyStatus, hasReportFlag,
} from "../../user/report/report.shared";
import { ReportQuery, ReviewInput } from "./adminReport.validation";

const contactFields = { ...profileFields, email: true, phone_number: true } as const;
const select = {
  ...reportFields, adminNote: true, reviewedBy: true, reviewedAt: true,
  reporter: { select: contactFields }, reportedUser: { select: contactFields },
} as const;
type Row = Prisma.UserReportGetPayload<{ select: typeof select }>;

function contact(user: Row["reporter"]) {
  return { ...profile(user), email: user.email, phoneNumber: user.phone_number };
}

async function present(rows: Row[]) {
  const details = await reportDetails(rows);
  return rows.map(row => ({
    ...row, status: publicStatus[row.status], ...details(row),
    reporter: contact(row.reporter), reportedUser: contact(row.reportedUser),
  }));
}

export async function getAllUserReportsService(query: ReportQuery) {
  const { page, limit, status, reason, reportedId, reporterId } = query;
  const modern = await hasReportFlag();
  const where: Prisma.UserReportWhereInput = { reportedId, reporterId };
  if (status) where.status = modern ? { in: [status, legacyStatus[status]] } : legacyStatus[status];
  if (reason && !modern) {
    const ids = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "UserReport" WHERE reason = ${reason}`;
    where.id = { in: ids.map(row => row.id) };
  } else {
    where.reason = reason;
  }
  const [rows, total] = await prisma.$transaction([
    prisma.userReport.findMany({
      where, select: { ...select, reason: modern, alsoBlock: modern }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit, take: limit,
    }),
    prisma.userReport.count({ where }),
  ]);
  return {
    count: rows.length, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    data: await present(rows),
  };
}

export async function getAdminReportByIdService(id: string) {
  const modern = await hasReportFlag();
  const row = await prisma.userReport.findUnique({ where: { id }, select: { ...select, reason: modern, alsoBlock: modern } });
  if (!row) throw new ReportError(404, "Report not found");
  return (await present([row]))[0];
}

export async function reviewReportService(id: string, input: ReviewInput) {
  const modern = await hasReportFlag();
  const row = await prisma.userReport.update({
    where: { id },
    data: {
      status: modern ? input.status : legacyStatus[input.status], reviewedBy: null, reviewedAt: new Date(),
      adminNote: input.adminNote === undefined ? undefined : input.adminNote || null,
    },
    select: { ...select, reason: modern, alsoBlock: modern },
  }).catch(error => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new ReportError(404, "Report not found");
    }
    throw error;
  });
  return (await present([row]))[0];
}
