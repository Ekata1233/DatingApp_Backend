const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { EventEmitter } = require("node:events");
const { socketAuthMiddleware, registerSessionSockets, disconnectSession } = require("../src/middleware/socketAuth.middleware");
const { prisma } = require("../src/prisma/prismaClient");
const {
  getSessionExpiry,
  createRefreshToken, issueTokens, refreshTokenService, InvalidRefreshTokenError, SESSION_SECONDS,
} = require("../src/features/user/mobile-auth/token.service");

process.env.JWT_SECRET = "test-only-secret";
process.env.MOBILE_ACCESS_TOKEN_SECONDS = "900";

test("refresh lifetime is configurable only for new opted-in sessions", t => {
  const old = process.env.MOBILE_REFRESH_TOKEN_DAYS;
  t.after(() => {
    if (old === undefined) delete process.env.MOBILE_REFRESH_TOKEN_DAYS;
    else process.env.MOBILE_REFRESH_TOKEN_DAYS = old;
  });
  t.mock.method(Date, "now", () => 0);
  delete process.env.MOBILE_REFRESH_TOKEN_DAYS;
  assert.equal(getSessionExpiry(true).getTime(), 30 * 86400000);
  process.env.MOBILE_REFRESH_TOKEN_DAYS = "60";
  assert.equal(getSessionExpiry(true).getTime(), 60 * 86400000);
  assert.equal(getSessionExpiry(false).getTime(), 30 * 86400000);
  for (const invalid of ["0", "-1", "0.5", "bad", "999999999"]) {
    process.env.MOBILE_REFRESH_TOKEN_DAYS = invalid;
    assert.throws(() => getSessionExpiry(true), /MOBILE_REFRESH_TOKEN_DAYS/);
  }
});

function fixture(t, overrides = {}) {
  const pair = createRefreshToken();
  const session = {
    id: "session", userId: "user", isActive: true,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
    refreshTokenHash: pair.refreshTokenHash, ...overrides,
  };
  const userSession = {
    findUnique: ({ where }) => where.refreshTokenHash === session.refreshTokenHash ? { ...session } : null,
    updateMany: ({ where, data }) => {
      assert.deepEqual(where.user, { deleted_at: null, account_status: { in: ["ACTIVE", "PAUSED"] } });
      if (where.refreshTokenHash !== session.refreshTokenHash ||
          where.isActive !== session.isActive || session.expiresAt <= where.expiresAt.gt) {
        return { count: 0 };
      }
      Object.assign(session, data);
      return { count: 1 };
    },
  };
  t.mock.method(prisma, "$transaction", work => work({ userSession }));
  return { session, ...pair };
}

test("legacy and opted-in mobile JWTs retain session claims and token alias", t => {
  const { session, refreshToken } = fixture(t);
  for (const [enabled, ttl] of [[false, SESSION_SECONDS], [true, 900]]) {
    const result = issueTokens(session, refreshToken, enabled);
    assert.equal(result.token, result.accessToken);
    const claims = jwt.verify(result.token, process.env.JWT_SECRET);
    assert.equal(claims.sessionId, session.id);
    assert.equal(claims.userId, session.userId);
    assert.equal(claims.exp - claims.iat, result.expiresIn);
    assert.ok(result.expiresIn <= ttl && result.expiresIn >= ttl - 1);
  }
});

test("only one concurrent refresh succeeds and the replacement works", async t => {
  const { session, refreshToken } = fixture(t);
  const attempts = await Promise.allSettled([refreshTokenService(refreshToken), refreshTokenService(refreshToken)]);
  assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
  const result = attempts.find(a => a.status === "fulfilled").value;
  assert.notEqual(result.refreshToken, refreshToken);
  assert.notEqual(session.refreshTokenHash, result.refreshToken);
  await assert.rejects(refreshTokenService(refreshToken), InvalidRefreshTokenError);
  const next = await refreshTokenService(result.refreshToken);
  assert.equal(next.refreshTokenExpiresAt, session.expiresAt);
  assert.notEqual(next.accessToken, result.accessToken);
});

test("rotation cannot extend a session ending in one minute", async t => {
  const { refreshToken } = fixture(t, { expiresAt: new Date(Date.now() + 60000) });
  const result = await refreshTokenService(refreshToken);
  assert.ok(result.expiresIn > 0 && result.expiresIn <= 60);
});

for (const overrides of [{ isActive: false }, { expiresAt: new Date(0) }]) {
  test("rejects invalid session " + JSON.stringify(overrides), async t => {
    const { refreshToken } = fixture(t, overrides);
    await assert.rejects(refreshTokenService(refreshToken), InvalidRefreshTokenError);
  });
}

test("rejects malformed refresh credentials", async () => {
  for (const token of [null, undefined, "bad", {}, "a".repeat(129)]) {
    await assert.rejects(refreshTokenService(token), InvalidRefreshTokenError);
  }
});

test("mobile sockets reject revoked sessions and disconnect on expiry", async t => {
  const { session, refreshToken } = fixture(t);
  const { token } = issueTokens(session, refreshToken, true);
  const socket = Object.assign(new EventEmitter(), {
    handshake: { auth: { token } },
    join: t.mock.fn(),
    disconnect: t.mock.fn(),
  });
  const next = t.mock.fn();
  const lookup = t.mock.fn(async () => null);
  const original = prisma.userSession.findFirst;
  prisma.userSession.findFirst = lookup;
  t.after(() => { prisma.userSession.findFirst = original; });
  await socketAuthMiddleware(socket, next);
  assert.equal(next.mock.calls[0].arguments[0].message, "SESSION_EXPIRED");
  lookup.mock.mockImplementation(async () => session);
  await socketAuthMiddleware(socket, next);
  assert.equal(next.mock.calls[1].arguments.length, 0);
  assert.equal(socket.sessionId, session.id);
  const io = new EventEmitter();
  const disconnectSockets = t.mock.fn();
  io.in = room => {
    assert.equal(room, "session:session");
    return { disconnectSockets };
  };
  registerSessionSockets(io);
  socket.expiresAt = Date.now() - 1;
  io.emit("connection", socket);
  assert.equal(socket.join.mock.calls[0].arguments[0], "session:session");
  assert.equal(socket.disconnect.mock.callCount(), 1);
  disconnectSession(session.id);
  assert.equal(disconnectSockets.mock.callCount(), 1);
});
