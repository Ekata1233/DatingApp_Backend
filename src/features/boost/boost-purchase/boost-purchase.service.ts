import {
  Prisma,
  PurchasePaymentMethod,
  TransactionSource,
  TransactionStatus,
  TransactionType,
} from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import { BoostPurchaseInput } from "./boost-purchase.validation";
import {
  consumeGooglePlayBoostPurchase,
  verifyGooglePlayBoostPurchase,
} from "./googlePlayBoost.service";
import { createHash } from "node:crypto";
import { GooglePlayInput } from "./boost-purchase.types";
import { validateAppleBoostOption, verifyAppleBoost } from "./appleBoost.service";
import { BOOST_GOOGLE_PRODUCTS } from "./boostGoogleProducts";

type WalletPurchaseInput = {
  boostOptionId: string;
};

export const purchaseBoostService = async (
  userId: string,
  input: BoostPurchaseInput,
) => {
  if (input.paymentMethod === "WALLET") {
    return purchaseBoostWithWalletService(userId, input);
  }

  if (input.paymentMethod === "GOOGLE_PLAY") {
    return purchaseBoostWithGooglePlayService(userId, input);
  }

  if (input.paymentMethod === "APPLE_STORE") {
    const environment = await verifyAppleBoost(userId, input);
    const { transactionId, productId, boostOptionId } = input;
    const reference = `apple_boost_${transactionId}`;
    const priorResult = async () => {
      const payment = await prisma.payment.findUnique({ where: { payment_id: reference } });
      if (!payment) return null;
      const receipt = payment.gatewayResponse as Prisma.JsonObject | null;
      console.log("Apple boost existing payment", {
        productId, boostOptionId, environment,
        ownerMatch: payment.userId === userId,
        status: payment.status,
        productMatch: receipt?.productId === productId,
        optionMatch: receipt?.boostOptionId === boostOptionId,
      });
      if (payment.userId !== userId || payment.status !== "COMPLETED" ||
          payment.purpose !== "BOOST" || receipt?.provider !== "APPLE_STORE" ||
          receipt.productId !== productId || receipt.environment !== environment ||
          receipt.boostOptionId !== boostOptionId || !receipt.result) {
        throw new Error("APPLE_BOOST_CONFLICT");
      }
      console.log("Apple boost retry returning original receipt", { productId, boostOptionId });
      return receipt.result;
    };
    const prior = await priorResult();
    if (prior) return prior;
    try {
      const result = await creditStoreBoost(userId, boostOptionId, reference, {
        provider: "APPLE_STORE", transactionId, productId, environment,
      });
      console.log("Apple boost credit committed", {
        productId, boostOptionId, environment,
        credited: result.purchasedBoosts,
        remaining: result.userBoost.remainingBoosts,
      });
      return result;
    } catch (error) {
      // A concurrent request may have committed the same unique payment first.
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2002" || error.code === "P2034")) {
        const committed = await priorResult();
        if (committed) return committed;
      }
      throw error;
    }
  }
  throw new Error("INVALID_PAYMENT_METHOD");
};

export const purchaseBoostWithWalletService = async (
  userId: string,
  input: WalletPurchaseInput,
) => {
  const { boostOptionId } = input;

  const result = await prisma.$transaction(
    async (tx) => {
      // -----------------------------------------
      // 1. Fetch selected Boost Option
      // -----------------------------------------
      const boostOption = await tx.boostOption.findUnique({
        where: {
          id: boostOptionId,
        },

        include: {
          boost: true,
        },
      });

      if (!boostOption) {
        throw new Error("BOOST_OPTION_NOT_FOUND");
      }

      if (!boostOption.is_active || !boostOption.boost.is_active) {
        throw new Error("BOOST_OPTION_NOT_ACTIVE");
      }

      if (boostOption.boostCount <= 0) {
        throw new Error("INVALID_BOOST_COUNT");
      }

      // -----------------------------------------
      // 2. Get final package amount from database
      // -----------------------------------------

      const amount = new Prisma.Decimal(boostOption.totalPrice);

      if (!amount.isFinite() || amount.lte(0)) {
        throw new Error("INVALID_BOOST_PRICE");
      }

      // -----------------------------------------
      // 3. Fetch user wallet
      // -----------------------------------------

      const wallet = await tx.wallet.findUnique({
        where: {
          userId,
        },
      });

      if (!wallet) {
        throw new Error("WALLET_NOT_FOUND");
      }

      // -----------------------------------------
      // 4. Check wallet balance
      // -----------------------------------------

      const balanceBefore = new Prisma.Decimal(wallet.balance);

      if (balanceBefore.lt(amount)) {
        throw new Error("INSUFFICIENT_WALLET_BALANCE");
      }

      // -----------------------------------------
      // 5. Deduct wallet balance atomically
      // -----------------------------------------

      const deduction = await tx.wallet.updateMany({
        where: {
          id: wallet.id,

          balance: {
            gte: amount,
          },
        },

        data: {
          balance: {
            decrement: amount,
          },
        },
      });

      if (deduction.count !== 1) {
        throw new Error("INSUFFICIENT_WALLET_BALANCE");
      }

      // -----------------------------------------
      // 6. Fetch updated wallet balance
      // -----------------------------------------

      const updatedWallet = await tx.wallet.findUniqueOrThrow({
        where: {
          id: wallet.id,
        },
      });

      const balanceAfter = updatedWallet.balance;

      // -----------------------------------------
      // 7. Create wallet transaction
      // -----------------------------------------

      const walletTransaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,

          amount,

          type: TransactionType.PURCHASE,

          status: TransactionStatus.SUCCESS,

          source: TransactionSource.BOOST_PURCHASE,

          description: `Purchased ${boostOption.label}`,

          balanceBefore,

          balanceAfter,
        },
      });

      // -----------------------------------------
      // 8. Create Boost Purchase record
      // -----------------------------------------

      const purchase = await tx.boostPurchase.create({
        data: {
          userId,

          boostOptionId: boostOption.id,

          quantity: boostOption.boostCount,

          amount,

          paymentMethod: PurchasePaymentMethod.WALLET,

          walletTransactionId: walletTransaction.id,
        },
      });

      // -----------------------------------------
      // 9. Credit purchased Boosts
      // -----------------------------------------

      // -----------------------------------------
      // 9. Credit purchased Boosts
      // -----------------------------------------

      const now = new Date();

      // Find existing wallet Boost balance
      // IMPORTANT:
      // Match by user + boostId, NOT boost_option_id.
      //
      // Example:
      // User buys "5 Boosts" first,
      // then later buys "10 Boosts".
      // Both belong to BOOST, so they should accumulate.
      const existingUserBoost = await tx.userBoost.findFirst({
        where: {
          user_id: userId,
          boostId: boostOption.boost_id,
          is_active: true,
        },
        orderBy: {
          created_at: "desc",
        },
      });

      let userBoost;

      if (existingUserBoost) {
        // ---------------------------------------
        // Existing Boost balance -> ADD new boosts
        // ---------------------------------------

        userBoost = await tx.userBoost.update({
          where: {
            id: existingUserBoost.id,
          },
          data: {
            total_boosts: {
              increment: boostOption.boostCount,
            },

            remaining_boosts: {
              increment: boostOption.boostCount,
            },

            // Keep latest purchased option reference
            boost_option_id: boostOption.id,

            is_active: true,
          },
        });
      } else {
        // ---------------------------------------
        // First purchase -> Create UserBoost
        // ---------------------------------------

        userBoost = await tx.userBoost.create({
          data: {
            user_id: userId,

            boostId: boostOption.boost_id,

            boost_option_id: boostOption.id,

            total_boosts: boostOption.boostCount,

            remaining_boosts: boostOption.boostCount,

            weeklyLimit: 0,

            last_reset_at: now,

            next_reset_at: now,

            start_at: now,

            expires_at: null,

            is_active: true,
          },
        });
      }

      // -----------------------------------------
      // 10. Return purchase details
      // -----------------------------------------

      return {
        purchaseId: purchase.id,

        walletTransactionId: walletTransaction.id,

        boostOptionId: boostOption.id,

        boostType: boostOption.boost.name,

        packageName: boostOption.label,

        purchasedBoosts: boostOption.boostCount,

        boostDuration: boostOption.timePerBoost,

        amountPaid: amount.toFixed(2),

        wallet: {
          balanceBefore: balanceBefore.toFixed(2),

          amountDeducted: amount.toFixed(2),

          balanceAfter: balanceAfter.toFixed(2),
        },

        transaction: {
          id: walletTransaction.id,

          type: walletTransaction.type,

          status: walletTransaction.status,

          source: walletTransaction.source,

          description: walletTransaction.description,
        },

        userBoost: {
          id: userBoost.id,

          totalBoosts: userBoost.total_boosts,

          remainingBoosts: userBoost.remaining_boosts,

          expiresAt: userBoost.expires_at,
        },
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,

      timeout: 10000,
    },
  );

  return result;
};

export const purchaseBoostWithGooglePlayService = async (
  userId: string,
  input: GooglePlayInput,
) => {
  const { boostOptionId, productId, purchaseToken, orderId } = input;

  // 1. Ensure SKU belongs to the requested Boost option
  // if (
  //   BOOST_GOOGLE_PRODUCTS[productId] !== boostOptionId
  // ) {
  //   throw new Error("GOOGLE_PLAY_PRODUCT_MISMATCH");
  // }

  // 2. Verify payment with Google
  const verified = await verifyGooglePlayBoostPurchase(
    productId,
    purchaseToken,
  );

  if (orderId && verified.orderId && orderId !== verified.orderId) {
    throw new Error("GOOGLE_PLAY_ORDER_MISMATCH");
  }

  // 3. Deterministic idempotency key
  const tokenHash = createHash("sha256")
    .update(`${process.env.GOOGLE_PLAY_PACKAGE_NAME}:${purchaseToken}`)
    .digest("hex");

  const paymentReference = `gplay_boost_${tokenHash}`;

  const result = await creditStoreBoost(userId, boostOptionId, paymentReference, {
    provider: "GOOGLE_PLAY",
    orderId: verified.orderId ?? null,
    productId,
    purchaseTokenHash: tokenHash,
  });
  // 5. Consume after entitlement is committed.
  // Production: persist/retry this operation if Google is unavailable.
  try {
    await consumeGooglePlayBoostPurchase(productId, purchaseToken);
  } catch (error) {
    console.error("Google Play consumption pending retry", {
      purchaseId: result.purchaseId,
      error,
    });
  }

  return result;
};

type StorePayment =
  | { provider: "GOOGLE_PLAY"; orderId: string | null; productId: string; purchaseTokenHash: string }
  | { provider: "APPLE_STORE"; transactionId: string; productId: string; environment: string };

async function creditStoreBoost(
  userId: string,
  boostOptionId: string,
  paymentReference: string,
  store: StorePayment,
) {
  // 4. Atomic purchase and credit
  const result = await prisma.$transaction(
    async (tx) => {
      const boostOption = await tx.boostOption.findUnique({
        where: {
          id: boostOptionId,
        },
        include: {
          boost: true,
        },
      });

      if (!boostOption) {
        throw new Error("BOOST_OPTION_NOT_FOUND");
      }

      if (!boostOption.is_active || !boostOption.boost.is_active) {
        throw new Error("BOOST_OPTION_NOT_ACTIVE");
      }

      if (boostOption.boostCount <= 0) {
        throw new Error("INVALID_BOOST_COUNT");
      }

      const amount = new Prisma.Decimal(boostOption.totalPrice);

      if (!amount.isFinite() || amount.lte(0)) {
        throw new Error("INVALID_BOOST_PRICE");
      }

      if (store.provider === "APPLE_STORE") {
        console.log("Apple boost database option", {
          productId: store.productId, boostOptionId, boostId: boostOption.boost_id,
          count: boostOption.boostCount, duration: boostOption.timePerBoost,
        });
        validateAppleBoostOption(store.productId, boostOption);
      }

      // Unique payment reference prevents replay.
      const payment = await tx.payment.create({
        data: {
          userId,
          amount,
          currency: "INR",
          payment_id: paymentReference,
          status: "COMPLETED",
          purpose: "BOOST",
          paidAt: new Date(),
          transactionId: store.provider === "APPLE_STORE" ? store.transactionId : undefined,
          gatewayResponse: store,
        },
      });

      const purchase = await tx.boostPurchase.create({
        data: {
          userId,
          boostOptionId: boostOption.id,
          quantity: boostOption.boostCount,
          amount,
          paymentMethod: store.provider,

          paymentId: payment.payment_id,
        },
      });

      const now = new Date();

      const existingUserBoost = await tx.userBoost.findFirst({
        where: {
          user_id: userId,
          boostId: boostOption.boost_id,
          is_active: true,
        },
        orderBy: {
          created_at: "desc",
        },
      });

      let userBoost;

      if (existingUserBoost) {
        userBoost = await tx.userBoost.update({
          where: {
            id: existingUserBoost.id,
          },
          data: {
            total_boosts: {
              increment: boostOption.boostCount,
            },
            remaining_boosts: {
              increment: boostOption.boostCount,
            },
            boost_option_id: boostOption.id,
          },
        });
      } else {
        userBoost = await tx.userBoost.create({
          data: {
            user_id: userId,
            boostId: boostOption.boost_id,
            boost_option_id: boostOption.id,
            total_boosts: boostOption.boostCount,
            remaining_boosts: boostOption.boostCount,
            weeklyLimit: 0,
            last_reset_at: now,
            next_reset_at: now,
            start_at: now,
            expires_at: null,
            is_active: true,
          },
        });
      }

      const receipt = {
        purchaseId: purchase.id,
        paymentId: payment.id,
        paymentMethod: store.provider,
        ...(store.provider === "APPLE_STORE"
          ? { transactionId: store.transactionId, productId: store.productId }
          : { orderId: store.orderId }),
        boostOptionId: boostOption.id,
        boostType: boostOption.boost.name,
        packageName: boostOption.label,
        purchasedBoosts: boostOption.boostCount,
        boostDuration: boostOption.timePerBoost,
        amountPaid: amount.toFixed(2),
        userBoost: {
          id: userBoost.id,
          totalBoosts: userBoost.total_boosts,
          remainingBoosts: userBoost.remaining_boosts,
          expiresAt: userBoost.expires_at,
        },
      };
      if (store.provider === "APPLE_STORE") {
        // Save the original response atomically for retries after a lost response.
        await tx.payment.update({
          where: { id: payment.id },
          data: { gatewayResponse: {
            ...store, boostOptionId, result: JSON.parse(JSON.stringify(receipt)),
          } },
        });
      }
      return receipt;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5000,
      timeout: 10000,
    },
  );

  return result;
}
