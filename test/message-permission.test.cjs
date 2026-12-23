const test = require("node:test");
const assert = require("node:assert/strict");
// Use plain delegates because Prisma exposes model methods through a proxy.
const prisma = {
  userPrivacySettings: { findUnique() {} },
  userMatch: { findFirst() {} },
  conversation: { findUnique() {} },
  chatMessage: { findFirst() {} },
  userVerification: { findUnique() {} },
  userPackage: { findFirst() {} },
};
const client = require.resolve("../src/prisma/prismaClient");
require.cache[client] = { loaded: true, exports: { prisma } };
const { validateMessagePermission } = require("../src/features/chat/message/message-permission.helper");

function fixture(t, permissions) {
  const state = { matched: false, verification: null, membership: null };
  t.mock.method(prisma.userPrivacySettings, "findUnique", ({ where }) => {
    assert.equal(where.userId, "receiver");
    return permissions ? { messagePermission: permissions } : null;
  });
  t.mock.method(prisma.userMatch, "findFirst", ({ where }) => {
    assert.equal(where.is_active, true);
    assert.equal(where.is_deleted, false);
    assert.deepEqual(where.OR, [
      { user1Id: "sender", user2Id: "receiver" },
      { user1Id: "receiver", user2Id: "sender" },
    ]);
    return state.matched ? { id: "match" } : null;
  });
  t.mock.method(prisma.conversation, "findUnique", () => state.conversation);
  t.mock.method(prisma.chatMessage, "findFirst", () => state.trigger);
  t.mock.method(prisma.userVerification, "findUnique", ({ where }) => {
    assert.deepEqual(where.userId_type, { userId: "sender", type: "GOVERNMENT_ID" });
    return state.verification;
  });
  t.mock.method(prisma.userPackage, "findFirst", ({ where }) => {
    assert.equal(where.user_id, "sender");
    assert.equal(where.status, "ACTIVE");
    assert.ok(where.startDate.lte instanceof Date);
    assert.deepEqual(where.OR, [{ endDate: null }, { endDate: { gt: where.startDate.lte } }]);
    assert.deepEqual(where.package.name.in, ["PREMIUM", "VIP", "VIP_ELITE"]);
    return state.membership;
  });
  return state;
}

const send = (messageType = "TEXT") => validateMessagePermission("sender", "receiver", {
  conversationId: "chat", messageType,
});
const denied = (type) => assert.rejects(send(type), { statusCode: 403 });

for (const permissions of [null, [], ["MATCHES_ONLY"]]) {
  test(`requires an active match for ${JSON.stringify(permissions)}`, async t => {
    const state = fixture(t, permissions);
    await denied();
    state.matched = true;
    await send();
  });
}

test("only the intended reply to a real pending interaction can start a match", async t => {
  const state = fixture(t, ["MATCHES_ONLY"]);
  state.conversation = { match: false, matchPendingForUserId: "sender" };
  await denied();
  state.trigger = { senderId: "receiver" };
  await send();
  await denied("GIFT");
  state.conversation.matchPendingForUserId = "receiver";
  await denied();
});

test("verified only checks government ID and expiry independently of match", async t => {
  const state = fixture(t, ["VERIFIED_ONLY"]);
  await denied();
  state.verification = { status: "REJECTED" };
  await denied();
  state.verification = { status: "VERIFIED", expiresAt: new Date(0) };
  await denied();
  state.verification.expiresAt = null;
  await send();
});

test("paid only requires a current qualifying package", async t => {
  const state = fixture(t, ["PAID_ONLY"]);
  await denied();
  state.membership = { id: "active" };
  await send();
});

test("all selected permissions apply together", async t => {
  const state = fixture(t, ["PAID_ONLY", "MATCHES_ONLY", "VERIFIED_ONLY"]);
  state.matched = true;
  await denied();
  state.verification = { status: "VERIFIED" };
  await denied();
  state.membership = { id: "active" };
  await send();
  state.matched = false;
  await denied();
});
