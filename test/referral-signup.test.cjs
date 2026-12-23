const test = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../src/prisma/prismaClient");
const { applyReferralReward, runReferralTransaction } = require("../src/features/user/referral/referral.helper");
const { applyReferral, ReferralService } = require("../src/features/user/referral/referral.service");

function fixture(previous = true) {
  const phone = "+919999999999";
  const links = [];
  const credits = [];
  const tx = {
    user: {
      findUnique: ({where}) => ({
        id: where.id ?? where.referralCode,
        account_status: "ACTIVE", phone_number: phone,
        is_phone_verified: true, created_at: new Date(),
      }),
    },
    userReferral: {
      findUnique: () => links[0] ?? null,
      findFirst: ({where}) => {
        if (where.referrerId) return null;
        assert.deepEqual(where.referredUser, { phone_number: phone });
        assert.equal(where.referredUserId, undefined);
        return previous ? { id: "old-account-referral" } : null;
      },
      create: ({data}) => {
        links.push({id: "link", status: "PENDING", ...data});
        return links[0];
      },
      update: ({data}) => Object.assign(links[0], data),
    },
    rewardConfig: { findFirst: () => ({signupReward: 20, waitlistReward: 10}) },
    wallet: {
      upsert() {}, update() {},
      findUniqueOrThrow: ({where}) => ({id: where.userId, balance: 0}),
    },
    walletTransaction: { create: ({data}) => credits.push(data) },
    userReferralStats: { upsert() {} },
    $queryRaw() {},
  };
  return {tx, links, credits};
}

for (const code of ["ORIGINAL", "DIFFERENT"]) {
  test("OTP signup skips duplicate credits with " + code, async () => {
    const {tx, links, credits} = fixture();
    const result = await applyReferralReward(tx, "new-user", code);
    assert.equal(result.rewardApplied, false);
    assert.equal(result.success, false);
    assert.equal(links.length, 0);
    assert.equal(credits.length, 0);
  });
}

test("manual application and profile completion cannot pay again", async t => {
  const {tx, links, credits} = fixture();
  t.mock.method(prisma, "$transaction", work => work(tx));
  const result = await applyReferral("new-user", "OTHER");
  assert.equal(result.rewardApplied, false);
  await ReferralService.onRegistrationCompleted("new-user");
  assert.equal(credits.length, 0);
  assert.equal((await applyReferral("new-user", "NEXT")).success, false);
  assert.equal(links.length, 0);
  assert.equal(credits.length, 0);
});

test("new mobile receives both credits", async () => {
  const {tx, credits} = fixture(false);
  await applyReferralReward(tx, "new-user", "CODE");
  assert.deepEqual(credits.map(c => Number(c.amount)), [20, 10]);
});

test("serialization conflict retries in a fresh transaction", async t => {
  let calls = 0;
  t.mock.method(prisma, "$transaction", (work, options) => {
    assert.equal(options.isolationLevel, "Serializable");
    if (++calls === 1) throw new Prisma.PrismaClientKnownRequestError("conflict", {
      code: "P2034", clientVersion: Prisma.prismaVersion.client,
    });
    return work({});
  });
  assert.equal(await runReferralTransaction(async () => 42), 42);
  assert.equal(calls, 2);
});
