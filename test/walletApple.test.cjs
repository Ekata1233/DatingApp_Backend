// node -r ts-node/register/transpile-only --test test/walletApple.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const db = require("../src/prisma/prismaClient");
const store = require("../src/features/payment/inAppPurchase/appleStore");
const { addMoneySchema } = require("../src/features/wallet/wallet.validation");
const { addMoneyToWalletService } = require("../src/features/wallet/wallet.service");

const ios = { platform: "ios", amount: 100, productId: "credits", transactionId: "123" };
const userId = "11111111-1111-4111-8111-111111111111";

test("legacy and explicit Android requests remain valid", () => {
  const google = { amount: 100, productId: "credits", purchaseToken: "token", orderId: "order" };
  assert.deepEqual(addMoneySchema.parse(google), google);
  assert.ok(addMoneySchema.safeParse({ ...google, platform: "android" }).success);
  assert.equal(addMoneySchema.safeParse({ ...google, platform: "ios" }).success, false);
  assert.deepEqual(addMoneySchema.parse(ios), ios);
});

test("Apple credits only verified consumables and returns the same ledger entry on retry", async t => {
  process.env.APPLE_WALLET_PRODUCTS_JSON = '{"credits":100}';
  process.env.APPLE_WALLET_ENVIRONMENT = "Production";
  const signed = {
    transactionId: "123", productId: "credits", type: "Consumable", quantity: 1,
    appAccountToken: userId, bundleId: "example", environment: "Production",
  };
  let decoded = signed;
  t.mock.method(store, "getAppleConfig", () => ({ bundleId: "example" }));
  t.mock.method(store, "createAppleClient", () => ({
    getTransactionInfo: async () => ({ signedTransactionInfo: "signed" }),
  }));
  t.mock.method(store, "createAppleVerifier", () => ({
    verifyAndDecodeTransaction: async () => decoded,
  }));
  let balance = new Prisma.Decimal(20);
  let purchase, entry;
  const original = db.prisma;
  t.after(() => { db.prisma = original; });
  db.prisma = {
    walletApplePurchase: { findUnique: async () => purchase },
    walletTransaction: { findUniqueOrThrow: async () => entry },
  };
  db.prisma.$transaction = async fn => {
    let next;
    const result = await fn({
      wallet: { upsert: ({ update }) => ({
        id: "wallet", balance: balance.plus(update.balance.increment),
      }) },
      walletTransaction: { create: ({ data }) => (next = { ...data, id: "ledger" }) },
      walletApplePurchase: { create: ({ data }) => {
        if (purchase) throw new Prisma.PrismaClientKnownRequestError("duplicate", {
          code: "P2002", clientVersion: "5",
        });
        purchase = data;
      } },
    });
    entry = next;
    balance = entry.balanceAfter;
    return result;
  };
  const request = { ...ios, userId };
  await assert.rejects(addMoneyToWalletService({ ...request, amount: 999 }));
  for (const change of [
    { appAccountToken: undefined }, { appAccountToken: "other" }, { quantity: 2 },
    { productId: "other" }, { transactionId: "456" }, { type: "Non-Consumable" },
    { environment: "Sandbox" }, { revocationDate: 123 }, { bundleId: "other" },
  ]) {
    decoded = { ...signed, ...change };
    await assert.rejects(addMoneyToWalletService(request));
  }
  assert.equal(purchase, undefined);
  decoded = signed;
  const first = await addMoneyToWalletService(request);
  assert.equal(first.balanceBefore, 20);
  assert.equal(first.balanceAfter, 120);
  assert.equal(first.paymentMethod, "APPLE_APP_STORE");
  assert.deepEqual(await addMoneyToWalletService(request), first);
  assert.equal(balance.toNumber(), 120);
});
