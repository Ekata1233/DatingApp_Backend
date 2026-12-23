import { Server, Socket } from "socket.io";
import { messageService } from "../features/chat/message/message.service";
import { MessageType } from "@prisma/client";
import type { AuthenticatedSocket } from "../middleware/socketAuth.middleware";
import { messageRepository } from "../features/chat/message/message.repository";
import { AppError } from "../features/rose/AppError";

interface UsersMap {
  [userId: string]: string;
}

interface SendMessageData {
  userId: string;
  receiverId: string;
  conversationId: string;
  content?: string | null;
  messageType: MessageType;
  mediaUrl?: string | null;
}

interface TypingData {
  senderId: string;
  receiverId: string;
}

const users: UsersMap = {};

export default (io: Server, socket: Socket): void => {

  const userId = (socket as AuthenticatedSocket).userId;
  if (!userId) return;

  socket.on("join", () => {
    users[userId] = socket.id;
  });

  socket.on("send_message", async (data: SendMessageData) => {

    try {
      const recipient = await messageRepository.findOtherParticipant(data.conversationId, userId);
      if (!recipient || recipient.userId !== data.receiverId) {
        throw new AppError(403, "Invalid conversation recipient.");
      }
      const message = await messageService.createMessage({ ...data, userId });
      const receiverSocket = users[recipient.userId];
      if (receiverSocket) io.to(receiverSocket).emit("receive_message", message);
    } catch (error) {
      socket.emit("socket:error", {
        message: error instanceof AppError ? error.message : "Failed to send message",
      });
    }

  });

  socket.on("typing", (data: TypingData) => {

    const receiverSocket = users[data.receiverId];

    if (receiverSocket) {
      io.to(receiverSocket).emit("typing", data.senderId);
    }

  });

};
