const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../src/prisma/prismaClient");
const apple = require("../src/features/payment/inAppPurchase/appleStore");
const { walletBoostPurchaseSchema } = require("../src/features/boost/boost-purchase/boost-purchase.validation");
const { purchaseBoostService } = require("../src/features/boost/boost-purchase/boost-purchase.service");
const { validateAppleBoostOption } = require("../src/features/boost/boost-purchase/appleBoost.service");

const user = "11111111-1111-4111-8111-111111111111";
const input = {
  paymentMethod: "APPLE_STORE", transactionId: "12345",
  productId: "welvors_boost_5", boostOptionId: "74f50202-165f-4e9c-a6e4-4e52f101e0d6",
};
const option = {
  id: input.boostOptionId, boost_id: "5cbaf0ef-90fa-46cc-a8c0-5b1f5d450fa9",
  boostCount: 5, timePerBoost: 30, totalPrice: "1745", is_active: true,
  boost: { name: "Profile", is_active: true }, label: "5 Boosts",
};

test("boost payment validation accepts all three methods", () => {
  assert.deepEqual(walletBoostPurchaseSchema.parse(input), input);
  assert.equal(walletBoostPurchaseSchema.safeParse({ ...input, transactionId: "" }).success, false);
  for (const paymentMethod of ["WALLET", "GOOGLE_PLAY"]) {
    walletBoostPurchaseSchema.parse({ ...input, paymentMethod, purchaseToken: "abc" });
  }
});

test("one profile boost cannot buy a pack or a super boost", () => {
  assert.throws(() => validateAppleBoostOption("welvors_boost_1", option));
  validateAppleBoostOption("welvors_boost_1", { ...option, id: user, boostCount: 1 });
  assert.throws(() => validateAppleBoostOption("welvors_super_boost_5", option));
  validateAppleBoostOption("welvors_super_boost_5", { ...option,
    id: "b8bbbb64-20fa-4acf-a122-0f829e171725",
    boost_id: "49a88f14-3e53-4f5f-90a7-dd9cd8f8d812", timePerBoost: 180,
  });
});

test("Apple boost verifies ownership, credits once and returns the original receipt", async t => {
  process.env.APPLE_BOOST_ENVIRONMENT = "Production";
  process.env.APPLE_WALLET_PRODUCTS_JSON = "{}";
  const signed = {
    transactionId: input.transactionId, productId: input.productId,
    type: "Consumable", quantity: 1, bundleId: "app", environment: "Production", appAccountToken: user,
  };
  let transaction = signed;
  t.mock.method(apple, "getAppleConfig", () => ({ bundleId: "app" }));
  t.mock.method(apple, "createAppleClient", () => ({
    getTransactionInfo: async () => ({ signedTransactionInfo: "signed" }),
  }));
  t.mock.method(apple, "createAppleVerifier", () => ({
    verifyAndDecodeTransaction: async () => transaction,
  }));
  const original = db.prisma;
  t.after(() => { db.prisma = original; });
  let payment, credits = 0;
  db.prisma = {
    payment: { findUnique: async () => payment },
    $transaction: async fn => fn({
      boostOption: { findUnique: async () => option },
      payment: {
        create: async ({ data }) => payment = { ...data, id: "payment" },
        update: async ({ data }) => Object.assign(payment, data),
      },
      boostPurchase: { create: async ({ data }) => {
        assert.equal(data.paymentMethod, "APPLE_STORE");
        return { id: "purchase" };
      } },
      userBoost: {
        findFirst: async () => null,
        create: async ({ data }) => {
          credits += data.remaining_boosts;
          return { ...data, id: "boost" };
        },
      },
    }),
  };
  const run = () => purchaseBoostService(user, input);
  await assert.rejects(purchaseBoostService(user, { ...input, productId: "welvors_boost_10" }), /MISMATCH/);
  for (const change of [{ appAccountToken: "other" }, { transactionId: "different" },
    { productId: "wrong" }, { quantity: 2 }, { type: "Subscription" }, { revocationDate: 1 },
    { environment: "Sandbox" }, { bundleId: "other" }]) {
    transaction = { ...signed, ...change };
    await assert.rejects(run(), /VERIFICATION_FAILED/);
  }
  assert.equal(credits, 0);
  transaction = signed;
  const first = await run();
  assert.equal(first.purchasedBoosts, 5);
  assert.deepEqual(await run(), first);
  payment.userId = "different";
  await assert.rejects(run(), /CONFLICT/);
  assert.equal(credits, 5);
});
