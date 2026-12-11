import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { prisma } from "../../../prisma/prismaClient";
import { authenticateChatSocket, EventChatIdentity } from "./eventChat.auth";
import {
  actorKey,
  authorizeConversation,
  authorizeEventDate,
  ChatActor,
  conversationAudience,
  conversationAvailability,
  EventChatError,
  markDelivered,
  markRead,
  resolveChatActor,
  sendMessage,
} from "./eventChat.service";
import {
  notifyEventChat,
  publishPresence,
  publishPresenceSnapshot,
  publishTyping,
  setEventChatNamespace,
} from "./eventChat.socket.publisher";
import {
  actorRoom,
  ChatAck,
  conversationRoom,
  eventDateRoom,
} from "./eventChat.socket.types";
import {
  conversationPayload,
  handshakeToken,
  receiptPayload,
  sendPayload,
  subscription,
} from "./eventChat.socket.validation";

const typingTimeout = 5_000;
const maxJoined = 20;

function getSocketToken(socket: Socket): string {
  const authToken = socket.handshake.auth?.token;

  const authorizationHeader = socket.handshake.headers.authorization;

  const headerToken =
    typeof authorizationHeader === "string" &&
    /^Bearer\s+/i.test(authorizationHeader)
      ? authorizationHeader.replace(/^Bearer\s+/i, "").trim()
      : undefined;

  const token =
    typeof authToken === "string" && authToken.trim()
      ? authToken.trim()
      : headerToken;

  return handshakeToken.parse(token);
}

export function registerEventChatSocket(io: Server) {
  const namespace = io.of("/event-chat");
  // Reconnect through authorized history. This namespace does not replay cached private packets.
  namespace.adapter.persistSession = () => {};
  setEventChatNamespace(namespace);
  const writes = new Map<string, { count: number; until: number }>();
  const typing = new Map<string, Set<string>>();

  function background(task: Promise<unknown>) {
    void task.catch((error) => console.error("[EVENT CHAT SOCKET]", error));
  }

  namespace.use(async (socket, next) => {
    try {
      const token = getSocketToken(socket);

      const identity = await authenticateChatSocket(token);

      if (!identity) {
        return next(new Error("Unauthorized"));
      }

      socket.data.chatActor = await resolveChatActor(identity);

      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  namespace.on("connection", (socket) => {
    const actor: ChatActor = socket.data.chatActor;
    const key = actorKey(actor);
    const ownRoom = actorRoom(actor);
    const eventDates = new Map<string, Map<string, boolean>>();
    const conversations = new Map<
      string,
      { eventDateId: string; readOnly: boolean }
    >();
    const activeTyping = new Map<string, NodeJS.Timeout>();
    const lastTypingSignal = new Map<string, number>();
    let nextSubscription = 0;
    let changingSubscription = false;
    let auditing = false;
    let controlCount = 0;
    let controlUntil = 0;
    const connected = Promise.resolve(socket.join(ownRoom));

    async function authenticate() {
      const token = getSocketToken(socket);

      const identity = await authenticateChatSocket(token);

      if (!identity) {
        throw new EventChatError(401, "Session expired or invalid");
      }

      return identity;
    }

    function handle<T>(
      event: string,
      schema: z.ZodType<T>,
      action: (payload: T, identity: EventChatIdentity) => Promise<unknown>,
    ) {
      socket.on(event, async (payload: unknown, ack: unknown) => {
        if (typeof ack !== "function") return;
        const acknowledge = ack as (result: ChatAck) => void;
        try {
          const now = Date.now();
          if (now >= controlUntil) {
            controlUntil = now + 60_000;
            controlCount = 0;
          }
          if (++controlCount > 180)
            throw new EventChatError(429, "Too many socket requests");
          const input = schema.parse(payload);
          if (event === "event-chat:send") {
            const current = writes.get(key);
            const rate =
              current && current.until > now
                ? current
                : { count: 0, until: now + 60_000 };
            writes.set(key, rate);
            if (rate !== current) {
              setTimeout(() => {
                if (writes.get(key) === rate) writes.delete(key);
              }, 60_000).unref();
            }
            if (++rate.count > 30)
              throw new EventChatError(429, "Too many messages");
          }
          await connected;
          const identity = await authenticate();
          if (!socket.connected) return;
          acknowledge({ success: true, data: await action(input, identity) });
        } catch (error) {
          if (error instanceof z.ZodError)
            acknowledge({
              success: false,
              statusCode: 400,
              message: "Invalid chat request",
            });
          else if (error instanceof EventChatError) {
            acknowledge({
              success: false,
              statusCode: error.status,
              message: error.message,
            });
            if (error.status === 401) socket.disconnect();
          } else {
            console.error("[EVENT CHAT SOCKET]", error);
            acknowledge({
              success: false,
              statusCode: 500,
              message: "Event chat request failed",
            });
          }
        }
      });
    }

    function clearTyping(conversationId: string) {
      const timer = activeTyping.get(conversationId);
      if (!timer) return;
      clearTimeout(timer);
      activeTyping.delete(conversationId);
      const typingKey = `${conversationId}:${key}`;
      const devices = typing.get(typingKey);
      devices?.delete(socket.id);
      if (!devices?.size) {
        typing.delete(typingKey);
        background(
          publishTyping(
            conversationId,
            actor,
            false,
            new Set([socket.id]),
            () => !typing.has(typingKey),
          ),
        );
      }
    }

    function actorHasDate(eventDateId: string, except?: Socket) {
      for (const id of namespace.adapter.rooms.get(ownRoom) ?? []) {
        const device = namespace.sockets.get(id);
        if (
          device &&
          device !== except &&
          device.rooms.has(eventDateRoom(eventDateId))
        )
          return true;
      }
      return false;
    }

    async function leaveDate(eventDateId: string) {
      eventDates.delete(eventDateId);
      await socket.leave(eventDateRoom(eventDateId));
      if (!actorHasDate(eventDateId, socket))
        background(publishPresence(namespace, eventDateId, actor, false));
    }

    handle(
      "event-chat:subscribe",
      subscription,
      async ({ eventDateIds }, identity) => {
        if (changingSubscription || Date.now() < nextSubscription) {
          throw new EventChatError(429, "Too many subscription requests");
        }
        changingSubscription = true;
        nextSubscription = Date.now() + 1500;
        try {
          const requested = new Set(eventDateIds);
          const states = new Map<string, Map<string, boolean>>();
          for (const id of requested) {
            if (!eventDates.has(id))
              states.set(id, await conversationAvailability(identity, id));
            else await authorizeEventDate(identity, id);
          }
          if (!socket.connected)
            throw new EventChatError(401, "Socket disconnected");
          for (const id of eventDates.keys())
            if (!requested.has(id)) await leaveDate(id);
          for (const [id, state] of states) {
            const online = actorHasDate(id);
            await socket.join(eventDateRoom(id));
            eventDates.set(id, state);
            if (!online)
              background(publishPresence(namespace, id, actor, true));
            background(publishPresenceSnapshot(namespace, id, socket, actor));
          }
          return { eventDateIds: [...eventDates.keys()] };
        } finally {
          changingSubscription = false;
        }
      },
    );

    handle(
      "event-chat:join",
      conversationPayload,
      async ({ conversationId }, identity) => {
        const access = await authorizeConversation(
          prisma,
          identity,
          conversationId,
        );
        const { readOnly } = await conversationAudience(conversationId, [
          access.actor,
        ]);
        if (!socket.connected)
          throw new EventChatError(401, "Socket disconnected");
        if (
          !conversations.has(conversationId) &&
          conversations.size >= maxJoined
        ) {
          throw new EventChatError(429, "Too many joined conversations");
        }
        conversations.set(conversationId, {
          eventDateId: access.conversation.eventDateId,
          readOnly,
        });
        await socket.join(conversationRoom(conversationId));
        return {
          conversationId,
          eventDateId: access.conversation.eventDateId,
          readOnly,
        };
      },
    );

    handle(
      "event-chat:leave",
      conversationPayload,
      async ({ conversationId }) => {
        clearTyping(conversationId);
        lastTypingSignal.delete(conversationId);
        conversations.delete(conversationId);
        await socket.leave(conversationRoom(conversationId));
        return { conversationId };
      },
    );

    handle(
      "event-chat:send",
      sendPayload,
      async ({ conversationId, ...input }, identity) => {
        const result = await sendMessage(identity, conversationId, input);

        console.log("[EVENT CHAT] Conversation:", conversationId);

        console.log("[EVENT CHAT] Message created:", result.created);

        console.log(
          "[EVENT CHAT] Room members:",
          namespace.adapter.rooms.get(conversationRoom(conversationId))?.size ??
            0,
        );

        if (result.created) {
          console.log("[EVENT CHAT] Publishing message");

          notifyEventChat(conversationId, {
            kind: "message",
            message: result.message,
          });
        }
        return result.message;
      },
    );

    handle(
      "event-chat:read",
      receiptPayload,
      async ({ conversationId, messageId }, identity) => {
        const {
          changed,
          actor: reader,
          lastMessageId,
          messageCreatedAt,
        } = await markRead(identity, conversationId, messageId);
        if (changed)
          notifyEventChat(conversationId, {
            kind: "read",
            reader,
            lastMessageId,
            messageCreatedAt,
          });
        return { lastMessageId };
      },
    );

    handle(
      "event-chat:delivered",
      receiptPayload,
      async ({ conversationId, messageId }, identity) => {
        const {
          changed,
          actor: recipient,
          lastDeliveredMessageId,
          messageCreatedAt,
        } = await markDelivered(identity, conversationId, messageId);
        if (changed)
          notifyEventChat(conversationId, {
            kind: "delivery",
            recipient,
            lastDeliveredMessageId,
            messageCreatedAt,
          });
        return { lastDeliveredMessageId };
      },
    );

    handle(
      "event-chat:typing",
      conversationPayload,
      async ({ conversationId }, identity) => {
        if (!socket.rooms.has(conversationRoom(conversationId)))
          throw new EventChatError(403, "Join the conversation first");
        const currentTime = Date.now();
        if (currentTime - (lastTypingSignal.get(conversationId) ?? 0) < 750)
          return { conversationId };
        lastTypingSignal.set(conversationId, currentTime);
        const access = await authorizeConversation(
          prisma,
          identity,
          conversationId,
        );
        if (
          actorKey(access.actor) !== key ||
          !socket.rooms.has(conversationRoom(conversationId))
        ) {
          throw new EventChatError(403, "Conversation access changed");
        }
        const typingKey = `${conversationId}:${key}`;
        const devices = typing.get(typingKey) ?? new Set<string>();
        const alreadyTyping = devices.size > 0;
        devices.add(socket.id);
        typing.set(typingKey, devices);
        const previous = activeTyping.get(conversationId);
        if (previous) clearTimeout(previous);
        const timer = setTimeout(
          () => clearTyping(conversationId),
          typingTimeout,
        );
        timer.unref();
        activeTyping.set(conversationId, timer);
        if (!alreadyTyping) {
          background(
            publishTyping(
              conversationId,
              actor,
              true,
              new Set([socket.id]),
              () => typing.has(typingKey),
            ),
          );
        }
        return { conversationId };
      },
    );

    handle(
      "event-chat:stop-typing",
      conversationPayload,
      async ({ conversationId }, identity) => {
        await authorizeConversation(prisma, identity, conversationId);
        clearTyping(conversationId);
        return { conversationId };
      },
    );

    const audit = setInterval(async () => {
      if (auditing) return;
      auditing = true;
      try {
        const identity = await authenticate();
        if (actorKey(await resolveChatActor(identity)) !== key)
          throw new EventChatError(403, "Chat identity changed");
        for (const [eventDateId, previous] of eventDates) {
          try {
            const current = await conversationAvailability(
              identity,
              eventDateId,
            );
            if (!socket.rooms.has(eventDateRoom(eventDateId))) continue;
            for (const [conversationId, readOnly] of current) {
              if (
                previous.has(conversationId) &&
                previous.get(conversationId) !== readOnly
              ) {
                socket.emit("event-chat:conversation-updated", {
                  eventDateId,
                  conversationId,
                  readOnly,
                  available: true,
                });
              }
              const joined = conversations.get(conversationId);
              if (joined) joined.readOnly = readOnly;
            }
            eventDates.set(eventDateId, current);
          } catch (error) {
            if (!(error instanceof EventChatError)) throw error;
            await leaveDate(eventDateId);
            socket.emit("event-chat:subscription-revoked", { eventDateId });
          }
        }
        for (const [conversationId, state] of conversations) {
          try {
            if (eventDates.get(state.eventDateId)?.has(conversationId))
              continue;
            const { actor: member, conversation } = await authorizeConversation(
              prisma,
              identity,
              conversationId,
            );
            const { readOnly } = await conversationAudience(conversationId, [
              member,
            ]);
            if (
              readOnly !== state.readOnly &&
              socket.rooms.has(conversationRoom(conversationId))
            ) {
              state.readOnly = readOnly;
              socket.emit("event-chat:conversation-updated", {
                eventDateId: conversation.eventDateId,
                conversationId,
                readOnly,
              });
            }
          } catch (error) {
            if (!(error instanceof EventChatError)) throw error;
            clearTyping(conversationId);
            lastTypingSignal.delete(conversationId);
            conversations.delete(conversationId);
            await socket.leave(conversationRoom(conversationId));
            socket.emit("event-chat:conversation-updated", {
              eventDateId: state.eventDateId,
              conversationId,
              available: false,
            });
          }
        }
      } catch (error) {
        if (error instanceof EventChatError) socket.disconnect();
        else console.error("[EVENT CHAT SESSION]", error);
      } finally {
        auditing = false;
      }
    }, 30_000);
    audit.unref();

    socket.on("disconnecting", () => {
      clearInterval(audit);
      for (const conversationId of activeTyping.keys())
        clearTyping(conversationId);
      for (const eventDateId of eventDates.keys()) {
        if (!actorHasDate(eventDateId, socket))
          background(publishPresence(namespace, eventDateId, actor, false));
      }
      conversations.clear();
      eventDates.clear();
    });
  });
}
