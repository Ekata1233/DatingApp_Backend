import type { ChatActor, chatMessage } from "./eventChat.service";

export type ChatAck<T = unknown> =
  | { success: true; data: T }
  | { success: false; message: string; statusCode: number };

export type ChatChange =
  | { kind: "conversation" }
  | { kind: "message"; message: ReturnType<typeof chatMessage> }
  | { kind: "read"; reader: ChatActor; lastMessageId: number; messageCreatedAt: Date }
  | { kind: "delivery"; recipient: ChatActor; lastDeliveredMessageId: number; messageCreatedAt: Date }
  | { kind: "moderation"; messageId: number; removedAt: Date; messageCreatedAt: Date };

export const eventDateRoom = (id: string) => `event-chat:event-date:${id}`;
export const conversationRoom = (id: string) => `event-chat:conversation:${id}`;
export const actorRoom = (actor: ChatActor) => `event-chat:actor:${actor.role}:${actor.id}`;
