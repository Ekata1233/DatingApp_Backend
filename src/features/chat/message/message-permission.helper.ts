import { MessagePermission, MessageType } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import {
  findConversationMatchState,
  findMatchTriggerMessageRepository,
  matchRepository,
} from "../../match/match.repository";
import { AppError } from "../../rose/AppError";

const replyTypes = new Set<MessageType>(["TEXT", "IMAGE", "VIDEO", "AUDIO", "FILE", "LINK"]);

export async function validateMessagePermission(
  senderId: string,
  receiverId: string,
  reply?: { conversationId: string; messageType: MessageType },
) {
  const receiver = await prisma.user.findUnique({
    where: { id: receiverId },
    select: {
      account_status: true,
      deleted_at: true,
      privacySettings: { select: { messagePermission: true } },
    },
  });
  if (!receiver) throw new AppError(404, "RECEIVER_NOT_FOUND");
  if (receiver.account_status === "DELETED" || receiver.deleted_at !== null) {
    throw new AppError(403, "This account has been deleted. You can no longer send messages.");
  }

  const permissions = new Set(receiver.privacySettings?.messagePermission);
  if (!permissions.size) permissions.add(MessagePermission.MATCHES_ONLY);

  if (permissions.has("MATCHES_ONLY")) {
    const match = await matchRepository.findActiveMatch(senderId, receiverId);
    if (!match) {
      // The first reply to an incoming interaction is what creates the match.
      const pending = reply && replyTypes.has(reply.messageType)
        ? await findConversationMatchState(reply.conversationId)
        : null;
      const trigger = reply && !pending?.match && pending?.matchPendingForUserId === senderId
        ? await findMatchTriggerMessageRepository(reply.conversationId, senderId)
        : null;
      if (trigger?.senderId !== receiverId) {
        throw new AppError(403, "This user only accepts messages from matches.");
      }
    }
  }

  const now = new Date();
  if (permissions.has("VERIFIED_ONLY")) {
    const verification = await prisma.userVerification.findUnique({
      where: { userId_type: { userId: senderId, type: "GOVERNMENT_ID" } },
      select: { status: true, expiresAt: true },
    });
    if (verification?.status !== "VERIFIED" ||
        (verification.expiresAt && verification.expiresAt <= now)) {
      throw new AppError(403, "This user only accepts messages from verified users.");
    }
  }

  if (permissions.has("PAID_ONLY")) {
    const membership = await prisma.userPackage.findFirst({
      where: {
        user_id: senderId,
        status: "ACTIVE",
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gt: now } }],
        package: { name: { in: ["PREMIUM", "VIP", "VIP_ELITE"] } },
      },
      select: { id: true },
    });
    if (!membership) {
      throw new AppError(403, "This user only accepts messages from active Premium, VIP or VIP Elite members.");
    }
  }
}
