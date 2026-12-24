const test = require("node:test");
const assert = require("node:assert/strict");
process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 = "e30=";
process.env.APPLE_PACKAGE_ENVIRONMENT = "Production";
const db = require("../src/prisma/prismaClient");
const store = require("../src/features/payment/inAppPurchase/appleStore");
const { verifyPurchaseService } = require("../src/features/payment/inAppPurchase/purchaseVerification.service");

function setup(t) {
  const request = { platform: "ios", productId: "elite", priceId: "price", transactionId: "123" };
  const submitted = {
    transactionId: "123", originalTransactionId: "100", productId: "elite",
    purchaseDate: Date.now() - 1000, expiresDate: Date.now() + 60000,
    type: "Auto-Renewable Subscription", bundleId: "app", environment: "Production",
    appAccountToken: "owner",
  };
  const latest = { ...submitted };
  const history = [{
    id: "old", platform: "IOS", userId: "owner", productId: "vip",
    transactionId: "100", originalTransactionId: "100", userPackageId: "oldPlan",
    purchaseDate: new Date(submitted.purchaseDate - 10000),
  }];
  const writes = [];
  t.mock.method(store, "getAppleConfig", () => ({ bundleId: "app" }));
  t.mock.method(store, "createAppleClient", () => ({
    getTransactionInfo: async id => {
      assert.equal(id, request.transactionId);
      return { signedTransactionInfo: "submitted" };
    },
    getAllSubscriptionStatuses: async () => ({
      data: [{ lastTransactions: [{ signedTransactionInfo: "latest", status: 1 }] }],
    }),
  }));
  t.mock.method(store, "createAppleVerifier", () => ({
    verifyAndDecodeTransaction: async key => key === "submitted" ? submitted : latest,
  }));
  const original = db.prisma;
  t.after(() => { db.prisma = original; });
  const model = name => ({
    create: async ({ data }) => {
      writes.push([name, "create", data]);
      const row = { ...data, id: name };
      if (name === "purchase") history.unshift(row);
      return row;
    },
    update: async ({ data, where }) => {
      writes.push([name, "update", data]);
      return { ...data, id: where.id };
    },
  });
  const tx = {
    payment: model("payment"), userPackage: model("membership"),
    inAppPurchase: {
      ...model("purchase"),
      findMany: async () => history.slice(),
      findUnique: async () => history.find(row => row.transactionId === latest.transactionId),
    },
  };
  db.prisma = {
    packagePrice: { findUnique: async () => ({
      id: "price", active: true, packageId: "newPlan", package: { active: true, name: "Elite" },
    }) },
    inAppProduct: { findUnique: async () => ({ active: true, priceId: "price" }) },
    $transaction: async fn => fn(tx),
  };
  return { submitted, latest, history, writes, run: () => verifyPurchaseService("owner", request) };
}

test("effective plan change preserves old payment and retry creates no duplicates", async t => {
  const { run, writes, history } = setup(t);
  await run();
  assert.equal(writes[0][2].status, "EXPIRED");
  assert.equal(writes[1][2].packagePriceId, "price");
  assert.equal(writes[2][2].packageId, "newPlan");
  assert.equal(history[0].productId, "elite");
  assert.equal(history[1].productId, "vip");
  await run();
  assert.equal(writes.filter(([, op]) => op === "create").length, 3);
});

test("same-plan renewal uses the current transaction", async t => {
  const { run, latest, history, writes } = setup(t);
  history[0].productId = "elite";
  history[0].priceId = "price";
  latest.transactionId = "124";
  await run();
  assert.equal(writes[0][2].transactionId, "124");
  assert.ok(writes.every(([, op]) => op === "update"));
});

for (const [name, change, error] of [
  ["wrong transaction", s => s.submitted.transactionId = "999", /does not match/],
  ["wrong product", s => s.submitted.productId = "vip", /does not match/],
  ["wrong account token", s => s.submitted.appAccountToken = "other", /does not match/],
  ["another chain", s => s.latest.originalTransactionId = "999", /No eligible/],
  ["pending plan change", s => s.latest.productId = "vip", /No eligible/],
  ["revoked", s => s.latest.revocationDate = Date.now(), /No eligible/],
  ["different owner", s => s.history[0].userId = "other", /another account/],
  ["stale status", s => s.history[0].purchaseDate = new Date(), /Stale/],
]) {
  test(name, async t => {
    const state = setup(t);
    change(state);
    await assert.rejects(state.run(), error);
    assert.deepEqual(state.writes, []);
  });
}
