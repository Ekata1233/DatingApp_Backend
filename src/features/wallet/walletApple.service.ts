import { Environment, Type } from "@apple/app-store-server-library";
import { Prisma } from "@prisma/client";
import { prisma } from "../../prisma/prismaClient";
import {
  createAppleClient,
  createAppleVerifier,
  getAppleConfig,
} from "../payment/inAppPurchase/appleStore";
import type { AddMoneyData } from "./wallet.types";

type AppleTopUp = Extract<AddMoneyData, { platform: "ios" }>;

function walletAmount({ productId, amount }: AppleTopUp) {
  const products = JSON.parse(process.env.APPLE_WALLET_PRODUCTS_JSON || "{}");
  const credit = products && Object.prototype.hasOwnProperty.call(products, productId)
    ? products[productId] : undefined;
  if (typeof credit !== "number" || !Number.isFinite(credit) ||
      credit <= 0 || credit > 100000 || credit !== amount ||
      new Prisma.Decimal(credit).decimalPlaces() > 2) {
    throw new Error("Invalid Apple wallet product or amount");
  }
  return new Prisma.Decimal(credit);
}

async function verifyPurchase(data: AppleTopUp) {
  // Sandbox purchases must never credit real wallets.
  const environment = process.env.APPLE_WALLET_ENVIRONMENT ?? Environment.PRODUCTION;
  if (environment !== Environment.PRODUCTION &&
      !(environment === Environment.SANDBOX && process.env.NODE_ENV !== "production")) {
    throw new Error("Invalid Apple wallet environment");
  }
  const config = getAppleConfig();
  const client = createAppleClient(environment, config);
  const verifier = createAppleVerifier(environment, config);
  const { signedTransactionInfo } = await client.getTransactionInfo(data.transactionId);
  if (!signedTransactionInfo) throw new Error("Missing signed Apple transaction");
  const tx = await verifier.verifyAndDecodeTransaction(signedTransactionInfo);
  console.table({
    transactionIdMatch: tx.transactionId === data.transactionId,
    productIdMatch: tx.productId === data.productId,
    appAccountTokenPresent: !!tx.appAccountToken,
    appAccountTokenMatch:
      tx.appAccountToken?.toLowerCase() === data.userId.toLowerCase(),
    typeMatch: tx.type === Type.CONSUMABLE,
    quantityMatch: tx.quantity === 1,
    notRevoked: tx.revocationDate == null,
    environmentMatch: tx.environment === environment,
    bundleIdMatch: tx.bundleId === config.bundleId,
  });

  if (
    tx.transactionId !== data.transactionId ||
    tx.productId !== data.productId ||
    tx.appAccountToken?.toLowerCase() !== data.userId.toLowerCase() ||
    tx.type !== Type.CONSUMABLE ||
    tx.quantity !== 1 ||
    tx.revocationDate != null ||
    tx.environment !== environment ||
    tx.bundleId !== config.bundleId
  ) {
    throw new Error("Apple wallet transaction mismatch");
  }
  return environment;
}

export async function creditAppleWallet(data: AppleTopUp) {
  const { userId, productId, transactionId } = data;
  try {
    const amount = walletAmount(data);
    const environment = await verifyPurchase(data);
    const transaction = await prisma.$transaction(async (db) => {
      const wallet = await db.wallet.upsert({
        where: { userId },
        create: { userId, balance: amount },
        update: { balance: { increment: amount } },
      });
      const entry = await db.walletTransaction.create({
        data: {
          walletId: wallet.id,
          amount,
          type: "DEPOSIT",
          status: "SUCCESS",
          source: "WALLET_TOPUP",
          description: `Apple wallet top-up: ${productId}`,
          balanceBefore: wallet.balance.minus(amount),
          balanceAfter: wallet.balance,
        },
      });
      // A duplicate transaction ID rolls back both the increment and ledger entry.
      await db.walletApplePurchase.create({
        data: { transactionId, userId, productId, environment, walletTransactionId: entry.id },
      });
      return entry;
    }).catch(async (error) => {
      // A client may retry after losing the original success response.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
        throw error;
      }
      const prior = await prisma.walletApplePurchase.findUnique({ where: { transactionId } });
      if (!prior || prior.userId !== userId || prior.productId !== productId ||
          prior.environment !== environment) throw error;
      return prisma.walletTransaction.findUniqueOrThrow({
        where: { id: prior.walletTransactionId },
      });
    });
    return {
      walletId: transaction.walletId,
      addedAmount: transaction.amount.toNumber(),
      balanceBefore: transaction.balanceBefore.toNumber(),
      balanceAfter: transaction.balanceAfter.toNumber(),
      transactionId: transaction.id,
      transactionType: transaction.type,
      transactionStatus: transaction.status,
      source: transaction.source,
      paymentMethod: "APPLE_APP_STORE",
      productId,
      appleTransactionId: transactionId,
      createdAt: transaction.createdAt,
    };
  } catch (error) {
    console.error("Apple wallet top-up failed", error instanceof Error ? error.message : "Unknown error");
    throw new Error("Apple wallet top-up could not be verified or credited");
  }
}
