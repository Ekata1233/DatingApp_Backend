import cron from "node-cron";
import { prisma } from "../../../prisma/prismaClient";
import { creditPackageBenefits } from "../package-purchase/package-benefits.helper";

export async function activatePendingPackages(now = new Date()) {
  let after: string | undefined;
  const batchSize = 100;

  while (true) {
    const due = await prisma.userPackage.findMany({
      where: {
        status: "PENDING",
        startDate: { lte: now },
        id: { gt: after },
      },
      select: { id: true, user_id: true },
      orderBy: { id: "asc" },
      take: batchSize,
    });

    for (const { id, user_id } of due) {
      try {
        await prisma.$transaction(async (tx) => {
          // Catch up after downtime without granting an already-ended plan.
          await tx.userPackage.updateMany({
            where: {
              user_id,
              status: { in: ["ACTIVE", "PENDING"] },
              endDate: { lte: now },
            },
            data: { status: "EXPIRED" },
          });

          const active = await tx.userPackage.findFirst({
            where: { user_id, status: "ACTIVE" },
            select: { id: true },
          });
          if (active) return;

          const pending = await tx.userPackage.findFirst({
            where: { id, user_id, status: "PENDING", startDate: { lte: now } },
            select: { packageId: true },
          });
          if (!pending) return;

          const claimed = await tx.userPackage.updateMany({
            where: { id, status: "PENDING" },
            data: { status: "ACTIVE" },
          });
          if (claimed.count) {
            await creditPackageBenefits(tx, user_id, pending.packageId);
          }
        }, { isolationLevel: "Serializable" });
      } catch (error) {
        console.error("Pending package activation failed", id, error);
      }
    }

    if (due.length < batchSize) return;
    after = due[due.length - 1].id;
  }
}

export function startPendingPackageCron() {
  cron.schedule("*/10 * * * *", async () => {
    try {
      await activatePendingPackages();
    } catch (error) {
      console.error("Pending package cron failed", error);
    }
  }, { noOverlap: true });
}
