const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/prisma/prismaClient");
const { softDeleteOrganizer } = require("../src/features/event-partner/organizer-management/account/account.service");
const { verifyPartnerOtp } = require("../src/features/event-partner/auth/partnerAuth.service");

const input = { phoneNumber: "+919876543210", type: "ORGANIZER", otp: "123456" };
Object.assign(process.env, {
  NODE_ENV: "development",
  ALLOW_HARDCODED_OTP: "true",
  HARDCODED_OTP: input.otp,
  PARTNER_JWT_SECRET: "test-only",
});

test("deleted organizer number starts fresh onboarding while suspended numbers stay blocked", async t => {
  const old = { id: "old", sessionId: "session", phoneNumber: input.phoneNumber, accountStatus: "ACTIVE" };
  const businesses = [];
  const tx = {
    businessDetails: {
      findFirst: async () => null,
      create: async ({ data }) => {
        assert.equal(data.partnerId, "new");
        businesses.push({ id: "draft", ...data });
      },
    },
    $queryRaw: async () => [],
    host: { findMany: async () => [] },
    eventPartner: {
      findFirst: async ({ where }) => {
        assert.equal(where.phoneNumber, input.phoneNumber);
        assert.deepEqual(where.accountStatus, { not: "DELETED" });
        return old.accountStatus === where.accountStatus.not ? null : old;
      },
      create: async ({ data }) => {
        assert.equal(data.phoneNumber, input.phoneNumber);
        return { id: "new", ...data };
      },
      findUniqueOrThrow: async ({ where }) => ({ id: where.id, businesses, hosts: [] }),
    },
  };
  const original = prisma.$transaction;
  const update = prisma.eventPartner.updateMany;
  t.after(() => {
    prisma.$transaction = original;
    prisma.eventPartner.updateMany = update;
  });
  prisma.$transaction = async callback => callback(tx);
  prisma.eventPartner.updateMany = async ({ where, data }) => {
    assert.equal(where.accountStatus, "ACTIVE");
    Object.assign(old, data);
    return { count: 1 };
  };
  old.accountStatus = "SUSPENDED";
  await assert.rejects(verifyPartnerOtp(input), /not active/);
  old.accountStatus = "ACTIVE";
  assert.equal(await softDeleteOrganizer(old), true);
  assert.equal(old.accountStatus, "DELETED");
  assert.equal(old.phoneNumber, input.phoneNumber);
  const result = await verifyPartnerOtp(input);
  assert.equal(result.partner.id, "new");
  assert.equal(businesses[0].status, "DRAFT");
  assert.equal(result.is_register, true);
  assert.equal(result.nextScreen, "ORGANIZER_ONBOARDING");
});

