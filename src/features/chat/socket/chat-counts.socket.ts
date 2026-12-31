import { getIO } from "../../../config/socket";
import { prisma } from "../../../prisma/prismaClient";
import { chatRepository } from "../chat.repository";

// Serialize refreshes per conversation so a slow query cannot overwrite newer counts.
const pending = new Map<string, { dirty: boolean }>();

export async function emitChatCounts(conversationId: string) {
  const active = pending.get(conversationId);
  if (active) {
    active.dirty = true;
    return;
  }

  const state = { dirty: true };
  pending.set(conversationId, state);
  try {
    while (state.dirty) {
      state.dirty = false;
      try {
        const io = getIO();
        const participants = await prisma.conversationParticipant.findMany({
          where: { conversationId },
          select: { userId: true },
        });
        await Promise.all(participants.map(async ({ userId }) => {
          try {
            const counts = await chatRepository.getMessageCounts(conversationId, userId);
            io.to(`user:${userId}`).emit("chat:counts:updated", { conversationId, counts });
          } catch (error) {
            console.error("Failed to send chat counts", error);
          }
        }));
      } catch (error) {
        console.error("Failed to refresh chat counts", error);
      }
    }
  } finally {
    pending.delete(conversationId);
  }
}
