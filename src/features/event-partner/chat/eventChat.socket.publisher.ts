import type { Namespace, Socket } from "socket.io";
import { prisma } from "../../../prisma/prismaClient";
import { authenticateChatSocket } from "./eventChat.auth";
import { actorKey, ChatActor, ChatMember, chatMessage, conversationAudience, eventAudience, inboxMetadata } from "./eventChat.service";
import { actorRoom, ChatChange, conversationRoom, eventDateRoom } from "./eventChat.socket.types";
import { sendEventChatPush } from "./eventChat.push";

let namespace: Namespace | undefined;

export function setEventChatNamespace(value: Namespace) {
  namespace = value;
}

function sessionVerifier() {
  const sessions = new Map<
    string,
    ReturnType<typeof authenticateChatSocket>
  >();

  return async (
    socket: Socket,
    member: ChatMember,
    businessId: string | null,
  ) => {
    // Support handshake authentication
    const authToken = socket.handshake.auth?.token;

    // Support Authorization header (Postman)
    const authorizationHeader =
      socket.handshake.headers.authorization;

    const headerToken =
      typeof authorizationHeader === "string" &&
      /^Bearer\s+/i.test(authorizationHeader)
        ? authorizationHeader
            .replace(/^Bearer\s+/i, "")
            .trim()
        : undefined;

    const token =
      typeof authToken === "string" && authToken.trim()
        ? authToken.trim()
        : headerToken;

    if (!token || !socket.connected) {
      return false;
    }

    let verification = sessions.get(token);

    if (!verification) {
      verification = authenticateChatSocket(token);

      sessions.set(token, verification);
    }

    const identity = await verification;

    if (!identity) {
      socket.disconnect();
      return false;
    }

    return (
      socket.connected &&
      identity.role === member.actor.role &&
      identity.id ===
        (member.actor.role === "HOST"
          ? member.partnerId
          : member.actor.id) &&
      (identity.role === "USER" ||
        identity.businessId === businessId)
    );
  };
}

async function publish(conversationId: string, change: ChatChange) {
  const nsp = namespace;
  if (!nsp) return;
  const { conversation, members, businessId, readOnly } = await conversationAudience(conversationId);
  const eventDateId = conversation.eventDateId;
  const envelope = { eventDateId, conversationId };
  const verify = sessionVerifier();
  const online = new Set<string>();
  const recipients = new Map<string, Socket[]>();
  const active = new Map<string, Set<string>>();
  for (const id of nsp.adapter.rooms.get(conversationRoom(conversationId)) ?? []) {
    const actor: ChatActor | undefined = nsp.sockets.get(id)?.data.chatActor;
    if (!actor) continue;
    const key = actorKey(actor);
    const ids = active.get(key) ?? new Set<string>();
    ids.add(id);
    active.set(key, ids);
  }

  for (let offset = 0; offset < members.length; offset += 12) {
    const batch = members.slice(offset, offset + 12);
    await Promise.all(batch.map(async member => {
      const sockets: Socket[] = [];
      const key = actorKey(member.actor);
      const ids = new Set([...(active.get(key) ?? []), ...(nsp.adapter.rooms.get(actorRoom(member.actor)) ?? [])]);
      for (const id of ids) {
        const socket = nsp.sockets.get(id);
        if (socket && await verify(socket, member, businessId)) sockets.push(socket);
      }
      if (sockets.length) {
        online.add(key);
        recipients.set(key, sockets);
      }
    }));
  }

  const visibleSince = "messageCreatedAt" in change ? change.messageCreatedAt :
    change.kind === "message" ? change.message.createdAt : undefined;
  const visibleMembers = members.filter(member => !visibleSince || member.joinedAt <= visibleSince);
  const updateInbox = change.kind !== "delivery";
  const metadata = updateInbox
    ? await inboxMetadata(conversationId, visibleMembers.filter(member => recipients.has(actorKey(member.actor))))
        .catch(error => {
          console.error("[EVENT CHAT INBOX]", error);
          return [];
        })
    : [];
  const summaries = new Map(metadata.map(({ role, id, ...summary }) => [actorKey({ role, id }), summary]));
  let message = change.kind === "message" ? change.message : undefined;
  if (message) {
    const current = await prisma.eventChatMessage.findUnique({ where: { id: message.id } });
    // A moderation update may have committed while the send was being published.
    message = current && !current.removedAt ? chatMessage(current) : undefined;
    if (!message) return;
  }

  for (const member of visibleMembers) {
    const key = actorKey(member.actor);
    const summary = summaries.get(key);
    for (const socket of recipients.get(key) ?? []) {
      if (!socket.connected) continue;
      if (message) socket.emit("event-chat:message", { ...envelope, message });
      if (change.kind === "read") socket.emit("event-chat:read-updated", {
        ...envelope, reader: change.reader, lastMessageId: change.lastMessageId,
      });
      if (change.kind === "delivery") socket.emit("event-chat:delivery-updated", {
        ...envelope, recipient: change.recipient, lastDeliveredMessageId: change.lastDeliveredMessageId,
      });
      if (change.kind === "moderation") socket.emit("event-chat:message-removed", {
        ...envelope, messageId: change.messageId, removedAt: change.removedAt,
      });
      if (summary) socket.emit("event-chat:conversation-updated", {
        ...envelope, kind: conversation.kind, readOnly, ...summary,
      });
      if (updateInbox && socket.rooms.has(eventDateRoom(eventDateId))) {
        socket.emit("event-chat:changed", { ...envelope, change: change.kind });
      }
    }
  }

  if (message) {
    const sender = actorKey(message.sender);
    const tokens = visibleMembers.flatMap(member => {
      const key = actorKey(member.actor);
      return key !== sender && !online.has(key) && member.deviceToken ? [member.deviceToken] : [];
    });
    void sendEventChatPush([...new Set(tokens)], eventDateId, conversationId)
      .catch(error => console.error("[EVENT CHAT PUSH]", error instanceof Error ? error.name : "failed"));
  }
}

export function notifyEventChat(conversationId: string, change: ChatChange) {
  void publish(conversationId, change).catch(error => console.error("[EVENT CHAT PUBLISH]", error));
}

export async function publishTyping(
  conversationId: string, actor: ChatActor, isTyping: boolean, excludedIds: ReadonlySet<string>, stillCurrent: () => boolean,
) {
  const nsp = namespace;
  if (!nsp) return;
  const room = nsp.adapter.rooms.get(conversationRoom(conversationId));
  if (!room?.size) return;
  const targets = [...room].flatMap(id => {
    const socket = nsp.sockets.get(id);
    const member: ChatActor | undefined = socket?.data.chatActor;
    return socket && member && !excludedIds.has(id) ? [{ socket, member }] : [];
  });
  if (!targets.length) return;
  const { members, businessId } = await conversationAudience(conversationId, [actor, ...targets.map(target => target.member)]);
  const eligible = new Map(members.map(member => [actorKey(member.actor), member]));
  if (isTyping && !eligible.has(actorKey(actor))) return;
  const verify = sessionVerifier();
  for (const { socket, member } of targets) {
    const recipient = eligible.get(actorKey(member));
    if (recipient && await verify(socket, recipient, businessId) && stillCurrent() && socket.rooms.has(conversationRoom(conversationId))) {
      socket.volatile.emit("event-chat:typing", { conversationId, actor, isTyping });
    }
  }
}

export async function publishPresence(nsp: Namespace, eventDateId: string, actor: ChatActor, isOnline: boolean) {
  const room = nsp.adapter.rooms.get(eventDateRoom(eventDateId));
  if (!room?.size) return;
  const targets = [...room].flatMap(id => {
    const socket = nsp.sockets.get(id);
    const member: ChatActor | undefined = socket?.data.chatActor;
    return socket && member && member.role !== actor.role ? [{ socket, member }] : [];
  });
  if (!targets.length) return;
  const { date, members } = await eventAudience(eventDateId, [actor, ...targets.map(target => target.member)]);
  const eligible = new Map(members.map(member => [actorKey(member.actor), member]));
  if (!eligible.has(actorKey(actor))) return;
  const verify = sessionVerifier();
  for (const { socket, member } of targets) {
    const recipient = eligible.get(actorKey(member));
    if (recipient && await verify(socket, recipient, date.event.businessDetailsId) && socket.rooms.has(eventDateRoom(eventDateId))) {
      socket.emit("event-chat:presence", { actor, isOnline });
    }
  }
}

export async function publishPresenceSnapshot(nsp: Namespace, eventDateId: string, socket: Socket, actor: ChatActor) {
  const candidates = new Map<string, { actor: ChatActor; sockets: Socket[] }>();
  for (const id of nsp.adapter.rooms.get(eventDateRoom(eventDateId)) ?? []) {
    const peerSocket = nsp.sockets.get(id);
    const peer: ChatActor | undefined = peerSocket?.data.chatActor;
    if (!peerSocket || !peer || peer.role === actor.role) continue;
    const key = actorKey(peer);
    const candidate = candidates.get(key) ?? { actor: peer, sockets: [] };
    candidate.sockets.push(peerSocket);
    candidates.set(key, candidate);
  }
  if (!candidates.size) return;
  const { date, members } = await eventAudience(eventDateId, [actor, ...Array.from(candidates.values(), candidate => candidate.actor)]);
  const current = members.find(member => actorKey(member.actor) === actorKey(actor));
  const verify = sessionVerifier();
  if (!current || !await verify(socket, current, date.event.businessDetailsId)) return;
  for (const member of members) {
    for (const peer of candidates.get(actorKey(member.actor))?.sockets ?? []) {
      if (await verify(peer, member, date.event.businessDetailsId) && socket.rooms.has(eventDateRoom(eventDateId))) {
        socket.emit("event-chat:presence", { actor: member.actor, isOnline: true });
        break;
      }
    }
  }
}
