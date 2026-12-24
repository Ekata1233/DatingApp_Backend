import { Environment, Type } from "@apple/app-store-server-library";
import { createAppleClient, createAppleVerifier, getAppleConfig } from "../../payment/inAppPurchase/appleStore";
import type { BoostPurchaseInput } from "./boost-purchase.validation";

export type AppleBoostInput = Extract<BoostPurchaseInput, { paymentMethod: "APPLE_STORE" }>;

const profile = "5cbaf0ef-90fa-46cc-a8c0-5b1f5d450fa9";
const superBoost = "49a88f14-3e53-4f5f-90a7-dd9cd8f8d812";
const products = new Map<string, { boostId: string; count: number; optionId?: string }>([
  ["welvors_boost_1", { boostId: profile, count: 1 }],
  ["welvors_boost_5", { boostId: profile, count: 5, optionId: "74f50202-165f-4e9c-a6e4-4e52f101e0d6" }],
  ["welvors_boost_10", { boostId: profile, count: 10, optionId: "25cbd834-48fa-4d08-bfbc-76952eab6788" }],
  ["welvors_boost_20", { boostId: profile, count: 20, optionId: "e1ce9e68-849b-41c4-a4f4-65239983a473" }],
  ["welvors_super_boost_5", { boostId: superBoost, count: 5, optionId: "b8bbbb64-20fa-4acf-a122-0f829e171725" }],
  ["welvors_super_boost_10", { boostId: superBoost, count: 10, optionId: "8bcbdc9a-b1f3-4055-86f8-5194798ce274" }],
  ["welvors_super_boost_20", { boostId: superBoost, count: 20, optionId: "a1a60ded-c6dd-401a-aab6-54a017c0a7e9" }],
]);

export function validateAppleBoostOption(productId: string, option: {
  id: string; boost_id: string; boostCount: number; timePerBoost: number;
}) {
  const product = products.get(productId);
  if (!product || (product.optionId && product.optionId !== option.id) ||
      product.boostId !== option.boost_id || product.count !== option.boostCount ||
      option.timePerBoost !== (product.boostId === profile ? 30 : 180)) {
    throw new Error("APPLE_BOOST_PRODUCT_MISMATCH");
  }
}

function readProducts(value?: string): Record<string, unknown> {
  try {
    const products = JSON.parse(value ?? "{}");
    if (products && typeof products === "object" && !Array.isArray(products)) return products;
  } catch {
    // Do not include environment variable contents in errors.
  }
  throw new Error("APPLE_BOOST_NOT_CONFIGURED");
}

export async function verifyAppleBoost(userId: string, input: AppleBoostInput) {
  const product = products.get(input.productId);
  const wallet = readProducts(process.env.APPLE_WALLET_PRODUCTS_JSON);
  const { productId, boostOptionId, transactionId } = input;
  const environment = process.env.APPLE_BOOST_ENVIRONMENT ??
    process.env.APPLE_WALLET_ENVIRONMENT ?? Environment.PRODUCTION;
  const context = { environment, productId, boostOptionId };
  console.log("Apple boost product mapping", {
    ...context,
    productFound: !!product,
    mappedOptionId: product?.optionId,
    expectedCount: product?.count,
    walletProductConflict: Object.prototype.hasOwnProperty.call(wallet, productId),
  });
  if (Object.prototype.hasOwnProperty.call(wallet, productId) ||
      (environment !== Environment.PRODUCTION &&
       !(environment === Environment.SANDBOX && process.env.NODE_ENV !== "production"))) {
    throw new Error("APPLE_BOOST_NOT_CONFIGURED");
  }
  if (!product || (product.optionId && product.optionId !== boostOptionId)) {
    throw new Error("APPLE_BOOST_PRODUCT_MISMATCH");
  }

  try {
    const config = getAppleConfig();
    const client = createAppleClient(environment, config);
    const verifier = createAppleVerifier(environment, config);
    const { signedTransactionInfo } = await client.getTransactionInfo(transactionId);
    if (!signedTransactionInfo) throw new Error("Missing signed transaction");
    const tx = await verifier.verifyAndDecodeTransaction(signedTransactionInfo);
    const checks = {
      transactionIdMatch: tx.transactionId === transactionId,
      productIdMatch: tx.productId === productId,
      appAccountTokenPresent: tx.appAccountToken != null,
      appAccountTokenMatch: tx.appAccountToken?.toLowerCase() === userId.toLowerCase(),
      typeMatch: tx.type === Type.CONSUMABLE,
      quantityMatch: tx.quantity === 1,
      notRevoked: tx.revocationDate == null,
      environmentMatch: tx.environment === environment,
      bundleIdMatch: tx.bundleId === config.bundleId,
    };
    console.log("Apple boost transaction checks", { ...context, ...checks });
    if (!Object.values(checks).every(Boolean)) {
      throw new Error("Apple boost transaction mismatch");
    }
    return environment;
  } catch (error) {
    console.error("Apple boost verification failed", { environment, productId,
      error: error instanceof Error ? error.name : "Unknown" });
    throw new Error("APPLE_BOOST_VERIFICATION_FAILED");
  }
}
