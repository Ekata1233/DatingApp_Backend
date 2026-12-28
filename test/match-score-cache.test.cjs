const test = require("node:test");
const assert = require("node:assert/strict");

test("cached scores refresh after either profile changes or VIP access expires", async () => {
  const values = new Map();
  const redis = {
    mget: async (...keys) => keys.map(key => values.get(key) ?? null),
    incr: async key => values.set(key, (values.get(key) ?? 0) + 1),
    pipeline: () => ({
      set: (key, value) => values.set(key, value),
      exec: async () => {},
    }),
  };
  let reads = 0;
  let vip = true;
  const users = ["a", "b"].map(id => ({
    id, intentionId: "same",
    answer: [{ question: { key: "vip" }, option: { value: "same" } }],
  }));
  const prisma = {
    user: { findMany: async () => { reads++; return users; } },
    userPackage: { findMany: async () => vip ? [{user_id:"a"}, {user_id:"b"}] : [{user_id:"a"}] },
  };
  require.cache[require.resolve("../src/lib/redis")] = { loaded: true, exports: { redis } };
  require.cache[require.resolve("../src/prisma/prismaClient")] = { loaded: true, exports: { prisma } };
  const { matchScoreCache } = require("../src/features/match-score/match-score.cache");
  const { getMatchScoresForUsers } = require("../src/features/match-score/match-score.service");
  const score = async () => (await getMatchScoresForUsers("a", ["b"])).get("b").score;
  assert.equal(await score(), 32.67);
  assert.equal(await score(), 32.67);
  assert.equal(reads, 1);
  users[1].intentionId = "new";
  await matchScoreCache.invalidateUser("b");
  assert.equal(await score(), 21.67);
  users[0].intentionId = "new";
  await matchScoreCache.invalidateUser("a");
  assert.equal(await score(), 32.67);
  vip = false;
  assert.equal(await score(), 11);
});
