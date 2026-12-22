import { Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import { WithdrawalError } from "../../wallet/withdrawal/withdrawal.helper";

import type { WithdrawalStatus } from "../../wallet/withdrawal/withdrawal.types";

import type {
  AdminWithdrawalAction,
  AdminWithdrawalRecord,
  GetAdminWithdrawalsQuery,
} from "./withdrawal.types";

// ======================================================
// ADMIN WITHDRAWAL AND USER FIELDS
// ======================================================

const adminWithdrawalFields = Prisma.sql`w.*, json_build_object('id',u.id,'full_name',u.full_name,'email',u.email) AS "user"`;
const adminWithdrawalTables = Prisma.sql`FROM "WalletWithdrawal" w JOIN "Wallet" a ON a.id=w."walletId"
  JOIN "users" u ON u.id=a."userId"`;

// ======================================================
// GET ADMIN WITHDRAWAL AND LOCK DURING UPDATES
// ======================================================

export async function getAdminWithdrawalById(
  id: string,
  tx?: Prisma.TransactionClient,
) {
  const [row] = await (tx ?? prisma).$queryRaw<AdminWithdrawalRecord[]>`
    SELECT ${adminWithdrawalFields}
    ${adminWithdrawalTables}
    WHERE w.id = ${id}::uuid
    ${tx ? Prisma.sql`FOR UPDATE OF w` : Prisma.empty}
  `;
  if (!row) {
    throw new WithdrawalError(404, "Withdrawal not found");
  }
  return row;
}

// ======================================================
// FILTER AND PAGINATE ADMIN WITHDRAWALS
// ======================================================

export function getAdminWithdrawals(query: GetAdminWithdrawalsQuery) {
  const clauses = [Prisma.sql`TRUE`];
  if (query.userId) {
    clauses.push(Prisma.sql`u.id=${query.userId}::uuid`);
  }

  if (query.method) {
    clauses.push(
      Prisma.sql`w.method=${query.method}::"WithdrawalMethod"`,
    );
  }

  if (query.startDate) {
    clauses.push(
      Prisma.sql`w."createdAt">=${new Date(query.startDate)}`,
    );
  }

  if (query.endDate) {
    const end = new Date(
      Date.parse(query.endDate) +
        (query.endDate.length === 10 ? 86400000 : 1),
    );
    clauses.push(Prisma.sql`w."createdAt"<${end}`);
  }
  if (query.search) {
    const term = "%" + query.search + "%";
    clauses.push(Prisma.sql`(w."withdrawalNumber" ILIKE ${term} OR u.full_name ILIKE ${term}
      OR u.email ILIKE ${term} OR w."paymentReferenceNumber" ILIKE ${term})`);
  }
  const filter = Prisma.join(clauses, " AND ");
  const status = query.status
    ? Prisma.sql`AND w.status=${query.status}::"WithdrawalStatus"`
    : Prisma.empty;
  const sort = {
    newest: Prisma.sql`w."createdAt" DESC`,
    oldest: Prisma.sql`w."createdAt"`,
    amountAsc: Prisma.sql`w.amount`,
    amountDesc: Prisma.sql`w.amount DESC`,
  }[query.sortBy];
  return prisma.$transaction(
    [
      prisma.$queryRaw<AdminWithdrawalRecord[]>`
        SELECT ${adminWithdrawalFields}
        ${adminWithdrawalTables}
        WHERE ${filter} ${status}
        ORDER BY ${sort}, w.id
        LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}
      `,
      prisma.$queryRaw<
        { status: WithdrawalStatus; count: number }[]
      >`SELECT w.status,count(*)::int AS count
      ${adminWithdrawalTables} WHERE ${filter} GROUP BY w.status`,
    ],
    { isolationLevel: "RepeatableRead" },
  );
}

// ======================================================
// BUILD STATUS AND PAYMENT UPDATES
// ======================================================

function buildWithdrawalStatusUpdate(
  input: AdminWithdrawalAction,
  refundTransactionId?: string,
  paymentProofPath?: string,
) {
  switch (input.action) {
    case "approve":
      return Prisma.sql`
        status = 'APPROVED',
        "reviewedAt" = NOW(),
        "approvedAt" = NOW(),
        "adminRemarks" = ${input.adminRemarks ?? null}
      `;
    case "process":
      return Prisma.sql`
        status = 'PROCESSING'
      `;
    case "complete":
      return Prisma.sql`
        status = 'PROCESSED',
        "paidAt" = ${input.paidAt},
        "paidAmount" = ${input.paidAmount},
        "paymentScreenshotUrl" = ${paymentProofPath},
        "paymentReferenceNumber" = ${input.paymentReferenceNumber},
        "paymentRemarks" = ${input.paymentRemarks}
      `;
    case "reject":
      return Prisma.sql`
        status = 'REJECTED',
        "reviewedAt" = NOW(),
        "rejectedAt" = NOW(),
        "rejectionReason" = ${input.rejectionReason},
        "reversedAt" = NOW(),
        "reversalReason" = ${input.rejectionReason},
        "reversalTransactionId" = ${refundTransactionId}::uuid
      `;
    case "reverse":
      return Prisma.sql`
        status = 'REVERSED',
        "failureReason" = ${input.failureReason},
        "reversedAt" = NOW(),
        "reversalReason" = ${input.failureReason},
        "reversalTransactionId" = ${refundTransactionId}::uuid
      `;
  }
}

// ======================================================
// UPDATE WITHDRAWAL WITH EXPECTED STATUS
// ======================================================

export async function updateAdminWithdrawalStatus(
  tx: Prisma.TransactionClient,
  row: AdminWithdrawalRecord,
  input: AdminWithdrawalAction,
  refundTransactionId?: string,
  paymentProofPath?: string,
) {
  const updates = buildWithdrawalStatusUpdate(
    input,
    refundTransactionId,
    paymentProofPath,
  );

  const count = await tx.$executeRaw`
    UPDATE "WalletWithdrawal"
    SET ${updates}, "updatedAt" = NOW()
    WHERE id = ${row.id}::uuid
      AND status = ${row.status}::"WithdrawalStatus"
  `;
  if (count !== 1) {
    throw new WithdrawalError(409, "Withdrawal changed");
  }
}
