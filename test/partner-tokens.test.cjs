const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { prisma } = require("../src/prisma/prismaClient");
const { refreshPartnerToken } = require("../src/features/event-partner/auth/partnerAuth.service");
const { issueAccess, newRefreshToken, sessionExpiry, InvalidPartnerRefresh } =
  require("../src/features/event-partner/auth/partnerToken.service");

process.env.PARTNER_JWT_SECRET = "test-only";
process.env.PARTNER_ACCESS_TOKEN_SECONDS = "180";
process.env.PARTNER_REFRESH_TOKEN_DAYS = "30";

test("legacy partners keep 30 days and refresh sessions cap JWT expiry", () => {
  const legacy = jwt.verify(issueAccess("p", "s", null).token, process.env.PARTNER_JWT_SECRET);
  assert.equal(legacy.exp - legacy.iat, 30 * 86400);
  const end = new Date(Date.now() + 60000);
  const scoped = issueAccess("p", "s", end);
  assert.equal(jwt.decode(scoped.token).exp, Math.floor(end.getTime() / 1000));
  assert.throws(() => issueAccess("p", "s", new Date(0)), InvalidPartnerRefresh);
});

test("only one concurrent refresh wins and the selected business survives rotation", async t => {
  const initial = newRefreshToken();
  let hash = initial.refreshTokenHash;
  const expires = sessionExpiry();
  const partner = {
    id: "p", sessionId: "s", refreshRole: "ORGANIZER", refreshBusinessId: "b",
    refreshTokenExpiresAt: expires,
  };
  t.mock.method(prisma, "$transaction", async run => run({ eventPartner: {
    findUnique: async ({ where }) => where.refreshTokenHash === hash ? partner : null,
    updateMany: async ({ where, data }) => {
      assert.equal(where.businesses.some.id, "b");
      assert.equal(where.accountStatus, "ACTIVE");
      if (where.refreshTokenHash !== hash || expires <= where.refreshTokenExpiresAt.gt) return { count: 0 };
      hash = data.refreshTokenHash;
      return { count: 1 };
    },
  }}));
  const results = await Promise.allSettled([1, 2].map(() => refreshPartnerToken(initial.refreshToken)));
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const tokens = results.find(r => r.status === "fulfilled").value;
  const claims = jwt.verify(tokens.accessToken, process.env.PARTNER_JWT_SECRET);
  assert.equal(claims.exp - claims.iat, 180);
  assert.equal(claims.businessId, "b");
  assert.equal(claims.role, "ORGANIZER");
  assert.equal(tokens.refreshTokenExpiresAt, expires);
  await assert.rejects(refreshPartnerToken(initial.refreshToken), InvalidPartnerRefresh);
  await refreshPartnerToken(tokens.refreshToken);
});
