const test = require("node:test");
const assert = require("node:assert/strict");
const { updateDateInvites } = require("../src/features/dateNow/dateNow.helper");

async function approve(remainingSlots, recipients) {
  const chatMessage = {
    async findMany({ where }) {
      assert.equal(where.datePlanId, "plan");
      assert.equal(where.senderId, "host");
      assert.equal(where.messageType, "DATE_INVITE");
      assert.equal(where.deletedAt, null);
      assert.deepEqual(where.metadata, { path: ["status"], equals: "PENDING" });
      return recipients.map(userId => ({
        id: "invite-" + userId,
        metadata: { status: "PENDING", note: "original" },
        conversation: { participants: [{ userId: "host" }, { userId }] },
      }));
    },
    async update({ where, data }) {
      return { id: where.id, ...data };
    },
  };
  return updateDateInvites({ chatMessage }, "plan", "host", "alice", {
    confirmedDateId: "date",
    participantLimit: 2,
    approvedParticipants: 2 - remainingSlots,
    remainingSlots,
  });
}

test("approval updates the original invite and leaves other slots open", async () => {
  const updates = await approve(1, ["alice", "bob"]);
  assert.equal(updates.length, 1);
  const { message, receiverId } = updates[0];
  assert.equal(receiverId, "alice");
  assert.equal(message.id, "invite-alice");
  assert.equal(message.metadata.note, "original");
  assert.equal(message.metadata.status, "APPROVED");
  assert.equal(message.metadata.confirmedDateId, "date");
});

test("last slot closes other invites without sharing confirmation details", async () => {
  const [other, approved] = await approve(0, ["bob", "alice"]);
  assert.equal(other.receiverId, "bob");
  assert.equal(other.message.id, "invite-bob");
  assert.deepEqual(other.message.metadata, { note: "original", status: "REQUEST_CLOSED" });
  assert.equal(approved.message.metadata.status, "APPROVED");
  assert.equal(approved.message.metadata.remainingSlots, 0);
});

test("approval without a chat invite creates no message", async () => {
  assert.deepEqual(await approve(1, []), []);
});
