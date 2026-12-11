import { EventChatConversation, EventChatMessage, EventChatRole, Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import { EventChatIdentity } from "./eventChat.auth";

export class EventChatError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type ChatActor = { role: EventChatRole; id: string };
type Database = Prisma.TransactionClient;

export const actorKey = ({ role, id }: ChatActor) => `${role}:${id}`;
const activePartner = { accountStatus: "ACTIVE", isPhoneVerified: true, deletedAt: null } as const;
const eligibleBookings = ["CONFIRMED", "PARTIALLY_CANCELLED", "ATTENDED", "COMPLETED"] satisfies Prisma.EnumEventBookingStatusFilter["in"];
const archiveDelay = 7 * 24 * 60 * 60 * 1000;

async function eventContext(db: Database, eventDateId: string) {
  const date = await db.eventDate.findFirst({
    where: {
      id: eventDateId,
      event: { isDeleted: false, deletedAt: null, businessDetailsId: { not: null } },
    },
    select: {
      id: true, startDateTime: true, endDateTime: true, status: true,
      event: {
        select: {
          id: true, title: true, businessDetailsId: true, hostId: true, createdAt: true,
          businessDetails: { select: { partnerId: true, brandName: true, tradeName: true, legalName: true } },
        },
      },
    },
  });
  if (!date) throw new EventChatError(404, "Event date not found");
  return date;
}

type EventContext = Awaited<ReturnType<typeof eventContext>>;

function hostAssignment(date: EventContext): Prisma.EventHostWhereInput {
  return {
    eventId: date.event.id,
    status: { in: ["ACTIVE", "COMPLETED"] },
    removedAt: null,
  };
}

function eligibleHosts(date: EventContext): Prisma.HostWhereInput {
  return {
    businessId: date.event.businessDetailsId ?? undefined,
    status: "ACTIVE",
    acceptedAt: { not: null },
    declinedAt: null,
    removedAt: null,
    onboardingCompleted: true,
    canMessageGuests: true,
    partner: { is: activePartner },
    business: { status: "ACTIVE", onboardingCompleted: true },
    OR: [
      { assignedEvents: { some: hostAssignment(date) } },
      ...(date.event.hostId ? [{
        id: date.event.hostId,
        assignedEvents: { none: { eventId: date.event.id } },
      }] : []),
    ],
  };
}

function eventBookings(date: EventContext): Prisma.EventBookingWhereInput {
  return {
    eventId: date.event.id, eventDateId: date.id,
    cancelledAt: null, status: { in: eligibleBookings },
  };
}

async function membership(db: Database, date: EventContext, actor: ChatActor) {
  const [member] = await eventMembers(db, date, [actor]);
  return member?.joinedAt;
}

async function resolveActor(db: Database, date: EventContext, identity: EventChatIdentity) {
  if (identity.role !== "USER" && identity.businessId !== date.event.businessDetailsId) {
    throw new EventChatError(403, "You do not have access to this event chat");
  }

  let actor: ChatActor = { role: identity.role, id: identity.id };
  if (identity.role === "HOST") {
    const host = await db.host.findUnique({
      where: { businessId_partnerId: { businessId: identity.businessId, partnerId: identity.id } },
      select: { id: true },
    });
    if (!host) throw new EventChatError(403, "You do not have access to this event chat");
    actor = { role: "HOST", id: host.id };
  }

  const joinedAt = await membership(db, date, actor);
  if (!joinedAt) throw new EventChatError(403, "You do not have access to this event chat");
  return { actor, joinedAt };
}

function directActors(conversation: EventChatConversation): ChatActor[] {
  const { firstRole, firstId, secondRole, secondId } = conversation;
  if (!firstRole || !firstId || !secondRole || !secondId) return [];
  return [{ role: firstRole, id: firstId }, { role: secondRole, id: secondId }];
}

function isReadOnly(date: EventContext) {
  return date.status === "CANCELLED" ||
    Date.now() >= (date.endDateTime ?? date.startDateTime).getTime() + archiveDelay;
}

export async function authorizeConversation(db: Database, identity: EventChatIdentity, conversationId: string) {
  const conversation = await db.eventChatConversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw new EventChatError(404, "Conversation not found");
  const date = await eventContext(db, conversation.eventDateId);
  const { actor, joinedAt } = await resolveActor(db, date, identity);
  const participants = directActors(conversation);
  if (conversation.kind === "DIRECT" && !participants.some(member => actorKey(member) === actorKey(actor))) {
    throw new EventChatError(404, "Conversation not found");
  }
  return { conversation, date, actor, joinedAt, participants };
}

export function chatMessage(message: EventChatMessage) {
  const { id, conversationId, senderRole, senderId, text, createdAt, removedAt, clientId } = message;
  return {
    id, conversationId, sender: { role: senderRole, id: senderId },
    text: removedAt ? null : text, createdAt, removedAt, clientId,
  };
}

export async function authorizeEventDate(identity: EventChatIdentity, eventDateId: string) {
  const date = await eventContext(prisma, eventDateId);
  return resolveActor(prisma, date, identity);
}

export async function resolveChatActor(identity: EventChatIdentity): Promise<ChatActor> {
  if (identity.role !== "HOST") return { role: identity.role, id: identity.id };
  const host = await prisma.host.findFirst({
    where: {
      businessId: identity.businessId, partnerId: identity.id, status: "ACTIVE",
      acceptedAt: { not: null }, declinedAt: null, removedAt: null, onboardingCompleted: true,
      canMessageGuests: true, business: { status: "ACTIVE", onboardingCompleted: true },
    },
    select: { id: true },
  });
  if (!host) throw new EventChatError(403, "Host chat access is unavailable");
  return { role: "HOST", id: host.id };
}

export type ChatMember = { actor: ChatActor; joinedAt: Date; deviceToken?: string | null; partnerId?: string | null };

async function eventMembers(db: Database, date: EventContext, participants?: ChatActor[]) {
  const ids = (role: ChatActor["role"]) => participants?.filter(actor => actor.role === role).map(actor => actor.id);
  const organizerId = date.event.businessDetails?.partnerId;
  const [bookings, hosts, organizer] = await Promise.all([
    ids("USER")?.length === 0 ? [] : db.eventBooking.findMany({
      where: {
        ...eventBookings(date), userId: { in: ids("USER") },
        user: { deleted_at: null, account_status: { not: "DELETED" } },
      },
      orderBy: [{ confirmedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      distinct: ["userId"],
      select: { userId: true, confirmedAt: true, createdAt: true, user: { select: { device_token: true } } },
    }),
    !date.event.businessDetailsId || ids("HOST")?.length === 0 ? [] : db.host.findMany({
      where: { ...eligibleHosts(date), id: { in: ids("HOST") } },
      select: {
        id: true, partnerId: true, acceptedAt: true, deviceToken: true, partner: { select: { deviceToken: true } },
        assignedEvents: { where: hostAssignment(date), select: { assignedAt: true }, take: 1 },
      },
    }),
    organizerId && (!participants || ids("ORGANIZER")?.includes(organizerId))
      ? db.eventPartner.findFirst({
          where: { id: organizerId, ...activePartner }, select: { id: true, deviceToken: true },
        })
      : null,
  ]);
  const members: ChatMember[] = [
    ...bookings.map(booking => ({
      actor: { role: "USER" as const, id: booking.userId },
      joinedAt: booking.confirmedAt ?? booking.createdAt, deviceToken: booking.user.device_token,
    })),
    ...hosts.map(host => ({
      actor: { role: "HOST" as const, id: host.id },
      partnerId: host.partnerId,
      joinedAt: host.assignedEvents[0]?.assignedAt ??
        new Date(Math.max(date.event.createdAt.getTime(), host.acceptedAt?.getTime() ?? 0)),
      deviceToken: host.deviceToken ?? host.partner?.deviceToken,
    })),
  ];
  if (organizer) members.push({
    actor: { role: "ORGANIZER", id: organizer.id }, joinedAt: new Date(0), deviceToken: organizer.deviceToken,
  });
  return members;
}

export async function eventAudience(eventDateId: string, participants?: ChatActor[]) {
  const date = await eventContext(prisma, eventDateId);
  return { date, members: await eventMembers(prisma, date, participants) };
}

export async function conversationAudience(conversationId: string, candidates?: ChatActor[]) {
  const conversation = await prisma.eventChatConversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw new EventChatError(404, "Conversation not found");
  const participants = directActors(conversation);
  const audience = conversation.kind === "DIRECT" ? participants : candidates;
  const { date, members } = await eventAudience(conversation.eventDateId, audience);
  return {
    conversation, members, businessId: date.event.businessDetailsId,
    readOnly: isReadOnly(date) || (conversation.kind === "DIRECT" && members.length !== participants.length),
  };
}

export async function conversationAvailability(identity: EventChatIdentity, eventDateId: string) {
  const date = await eventContext(prisma, eventDateId);
  const { actor } = await resolveActor(prisma, date, identity);
  const conversations = await prisma.eventChatConversation.findMany({
    where: {
      eventDateId,
      OR: [{ kind: "GROUP" }, { firstRole: actor.role, firstId: actor.id }, { secondRole: actor.role, secondId: actor.id }],
    },
  });
  const peers = new Map(conversations.flatMap(conversation => {
    const peer = directActors(conversation).find(member => actorKey(member) !== actorKey(actor));
    return peer ? [[conversation.id, peer] as const] : [];
  }));
  const eligible = new Set((await eventMembers(prisma, date, [...peers.values()])).map(member => actorKey(member.actor)));
  return new Map(conversations.map(conversation => {
    const peer = peers.get(conversation.id);
    return [conversation.id, isReadOnly(date) || Boolean(peer && !eligible.has(actorKey(peer)))];
  }));
}

export async function inboxMetadata(conversationId: string, members: ChatMember[]) {
  if (members.length === 0) return [];
  const input = JSON.stringify(members.map(({ actor, joinedAt }) => ({ ...actor, joinedAt })));
  return prisma.$queryRaw<{
    role: ChatActor["role"]; id: string; unreadCount: number; lastReadMessageId: number | null;
    lastDeliveredMessageId: number | null; latestMessageId: number | null; latestText: string | null;
    latestCreatedAt: Date | null; latestRemovedAt: Date | null;
  }[]>`
    SELECT m.role, m.id, r."lastMessageId" AS "lastReadMessageId", r."lastDeliveredMessageId",
      latest.id AS "latestMessageId", CASE WHEN latest."removedAt" IS NULL THEN left(latest.text, 160) END AS "latestText",
      latest."createdAt" AS "latestCreatedAt", latest."removedAt" AS "latestRemovedAt",
      unread.count::integer AS "unreadCount"
    FROM jsonb_to_recordset(${input}::jsonb) m(role "EventChatRole", id uuid, "joinedAt" timestamp)
    LEFT JOIN event_chat_reads r ON r."conversationId" = ${conversationId}::uuid
      AND r."actorRole" = m.role AND r."actorId" = m.id
    LEFT JOIN LATERAL (
      SELECT id, text, "createdAt", "removedAt" FROM event_chat_messages
      WHERE "conversationId" = ${conversationId}::uuid AND "createdAt" >= m."joinedAt"
      ORDER BY id DESC LIMIT 1
    ) latest ON true
    CROSS JOIN LATERAL (
      SELECT count(*) FROM event_chat_messages
      WHERE "conversationId" = ${conversationId}::uuid AND "createdAt" >= m."joinedAt"
        AND id > COALESCE(r."lastMessageId", 0) AND "removedAt" IS NULL
        AND ("senderRole", "senderId") <> (m.role, m.id)
    ) unread
  `;
}
export async function listContacts(identity: EventChatIdentity, eventDateId: string, after: string | undefined, limit: number) {
  const date = await eventContext(prisma, eventDateId);
  const { actor } = await resolveActor(prisma, date, identity);
  const business = date.event.businessDetails;
  const organizerId = business?.partnerId;
  const [organizer, hosts, users] = await Promise.all([
    actor.role !== "ORGANIZER" && organizerId
      ? membership(prisma, date, { role: "ORGANIZER", id: organizerId })
      : undefined,
    actor.role !== "HOST" && date.event.businessDetailsId
      ? prisma.host.findMany({
          where: eligibleHosts(date),
          select: { id: true, fullName: true },
          orderBy: { id: "asc" },
        })
      : [],
    actor.role !== "USER"
      ? prisma.user.findMany({
          where: {
            id: { gt: after },
            deleted_at: null, account_status: { not: "DELETED" },
            EventBooking: { some: eventBookings(date) },
          },
          select: { id: true, full_name: true },
          orderBy: { id: "asc" }, take: limit + 1,
        })
      : [],
  ]);

  return {
    staff: [
      ...(organizer && business ? [{
        role: "ORGANIZER", id: business.partnerId,
        name: business.brandName ?? business.tradeName ?? business.legalName,
      }] : []),
      ...hosts.map(host => ({ role: "HOST", id: host.id, name: host.fullName })),
    ],
    users: users.slice(0, limit).map(user => ({ role: "USER", id: user.id, name: user.full_name })),
    nextUserCursor: users.length > limit ? users[limit - 1].id : null,
  };
}

export async function listConversations(identity: EventChatIdentity, eventDateId: string, after: string | undefined, limit: number) {
  const date = await eventContext(prisma, eventDateId);
  const { actor, joinedAt } = await resolveActor(prisma, date, identity);
  let group: EventChatConversation | null = null;
  if (!after) {
    const where = { eventDateId_key: { eventDateId, key: "group" } };
    group = await prisma.eventChatConversation.findUnique({ where });
    if (!group) {
      await prisma.eventChatConversation.createMany({
        data: { eventDateId, key: "group", kind: "GROUP" }, skipDuplicates: true,
      });
      group = await prisma.eventChatConversation.findUniqueOrThrow({ where });
    }
  }
  const direct = await prisma.eventChatConversation.findMany({
    where: {
      eventDateId, kind: "DIRECT", id: { gt: after },
      OR: [
        { firstRole: actor.role, firstId: actor.id },
        { secondRole: actor.role, secondId: actor.id },
      ],
    },
    orderBy: { id: "asc" }, take: limit + 1,
  });

  const conversations = await Promise.all([...(group ? [group] : []), ...direct.slice(0, limit)].map(async conversation => {
    const participants = directActors(conversation);
    const other = participants.find(member => actorKey(member) !== actorKey(actor));
    const [[summary], recipientJoinedAt] = await Promise.all([
      inboxMetadata(conversation.id, [{ actor, joinedAt }]),
      other ? membership(prisma, date, other) : undefined,
    ]);
    const { role: summaryRole, id: summaryActorId, ...metadata } = summary;

    return {
      id: conversation.id, kind: conversation.kind, participants,
      readOnly: isReadOnly(date) || Boolean(other && !recipientJoinedAt),
      ...metadata,
    };
  }));

  return {
    eventDateId, eventTitle: date.event.title, actor, conversations,
    nextCursor: direct.length > limit ? direct[limit - 1].id : null,
  };
}

export async function openDirect(identity: EventChatIdentity, eventDateId: string, recipient: ChatActor) {
  return prisma.$transaction(async db => {
    const date = await eventContext(db, eventDateId);
    const { actor } = await resolveActor(db, date, identity);
    if (actor.role === recipient.role || !await membership(db, date, recipient)) {
      throw new EventChatError(404, "Chat recipient is unavailable for this event date");
    }

    const [first, second] = [actor, recipient].sort((a, b) => actorKey(a).localeCompare(actorKey(b)));
    const key = `${actorKey(first)}|${actorKey(second)}`;
    const where = { eventDateId_key: { eventDateId, key } };
    if (isReadOnly(date)) {
      const existing = await db.eventChatConversation.findUnique({ where });
      if (!existing) throw new EventChatError(409, "Event chat is read-only");
      return { id: existing.id, kind: existing.kind, created: false };
    }

    const created = await db.eventChatConversation.createMany({
      data: {
        eventDateId, key, kind: "DIRECT",
        firstRole: first.role, firstId: first.id, secondRole: second.role, secondId: second.id,
      },
      skipDuplicates: true,
    });
    const conversation = await db.eventChatConversation.findUniqueOrThrow({ where });
    return { id: conversation.id, kind: conversation.kind, created: created.count > 0 };
  });
}

export async function listMessages(identity: EventChatIdentity, conversationId: string, before: number | undefined, limit: number, after?: number) {
  if (before !== undefined && after !== undefined) throw new EventChatError(400, "Use either before or after");
  const { joinedAt } = await authorizeConversation(prisma, identity, conversationId);
  const rows = await prisma.eventChatMessage.findMany({
    where: { conversationId, createdAt: { gte: joinedAt }, id: { lt: before, gt: after } },
    orderBy: { id: after === undefined ? "desc" : "asc" }, take: limit + 1,
  });
  const messages = rows.slice(0, limit);
  return { messages: messages.map(chatMessage), nextCursor: rows.length > limit ? messages[limit - 1].id : null };
}

export async function sendMessage(identity: EventChatIdentity, conversationId: string, input: { clientId: string; text: string }) {
  return prisma.$transaction(async db => {
    // Serialize message numbering within each conversation for cursor and read ordering.
    await db.$queryRaw`SELECT id FROM event_chat_conversations WHERE id = ${conversationId}::uuid FOR UPDATE`;
    const { date, actor, participants, joinedAt } = await authorizeConversation(db, identity, conversationId);
    const key = { conversationId, senderRole: actor.role, senderId: actor.id, clientId: input.clientId };
    const existing = await db.eventChatMessage.findUnique({
      where: { conversationId_senderRole_senderId_clientId: key },
    });
    if (existing) {
      if (existing.text !== input.text || existing.createdAt < joinedAt) {
        throw new EventChatError(409, "This client message ID was already used");
      }
      return { message: chatMessage(existing), created: false };
    }
    if (isReadOnly(date)) throw new EventChatError(409, "Event chat is read-only");
    const other = participants.find(member => actorKey(member) !== actorKey(actor));
    if (other && !await membership(db, date, other)) throw new EventChatError(409, "Chat recipient is unavailable");
    const message = await db.eventChatMessage.create({ data: { ...key, text: input.text, createdAt: new Date() } });
    return { message: chatMessage(message), created: true };
  });
}

async function visibleMessage(db: Database, conversationId: string, messageId: number, joinedAt: Date) {
  const message = await db.eventChatMessage.findFirst({
    where: { id: messageId, conversationId, createdAt: { gte: joinedAt } },
  });
  if (!message) throw new EventChatError(404, "Message not found");
  return message;
}

export async function markRead(identity: EventChatIdentity, conversationId: string, messageId: number) {
  return prisma.$transaction(async db => {
    const { actor, joinedAt } = await authorizeConversation(db, identity, conversationId);
    const message = await visibleMessage(db, conversationId, messageId, joinedAt);
    const key = { conversationId, actorRole: actor.role, actorId: actor.id };
    const inserted = await db.eventChatRead.createMany({
      data: { ...key, lastMessageId: messageId }, skipDuplicates: true,
    });
    const updated = await db.eventChatRead.updateMany({
      where: { ...key, OR: [{ lastMessageId: null }, { lastMessageId: { lt: messageId } }] },
      data: { lastMessageId: messageId },
    });
    const read = await db.eventChatRead.findUniqueOrThrow({
      where: { conversationId_actorRole_actorId: key }, select: { lastMessageId: true },
    });
    return { lastMessageId: read.lastMessageId!, actor, messageCreatedAt: message.createdAt, changed: inserted.count > 0 || updated.count > 0 };
  });
}

export async function markDelivered(identity: EventChatIdentity, conversationId: string, messageId: number) {
  return prisma.$transaction(async db => {
    const { actor, joinedAt } = await authorizeConversation(db, identity, conversationId);
    const message = await visibleMessage(db, conversationId, messageId, joinedAt);
    if (message.senderRole === actor.role && message.senderId === actor.id) {
      throw new EventChatError(400, "Only a recipient can acknowledge delivery");
    }
    if (message.removedAt) throw new EventChatError(409, "Message was removed");
    const key = { conversationId, actorRole: actor.role, actorId: actor.id };
    const inserted = await db.eventChatRead.createMany({
      data: { ...key, lastDeliveredMessageId: messageId }, skipDuplicates: true,
    });
    const updated = await db.eventChatRead.updateMany({
      where: { ...key, OR: [{ lastDeliveredMessageId: null }, { lastDeliveredMessageId: { lt: messageId } }] },
      data: { lastDeliveredMessageId: messageId },
    });
    const read = await db.eventChatRead.findUniqueOrThrow({
      where: { conversationId_actorRole_actorId: key }, select: { lastDeliveredMessageId: true },
    });
    return {
      lastDeliveredMessageId: read.lastDeliveredMessageId!, actor, messageCreatedAt: message.createdAt,
      changed: inserted.count > 0 || updated.count > 0,
    };
  });
}

export async function readReceipts(identity: EventChatIdentity, conversationId: string, messageId: number) {
  const { date, joinedAt } = await authorizeConversation(prisma, identity, conversationId);
  const message = await visibleMessage(prisma, conversationId, messageId, joinedAt);
  const reads = await prisma.eventChatRead.findMany({
    where: {
      conversationId, lastMessageId: { gte: messageId },
      NOT: { actorRole: message.senderRole, actorId: message.senderId },
    },
    select: { actorRole: true, actorId: true },
  });
  const members = await eventMembers(prisma, date, reads.map(read => ({ role: read.actorRole, id: read.actorId })));
  return { messageId, readCount: members.filter(member => member.joinedAt <= message.createdAt).length };
}

export async function moderateMessage(identity: EventChatIdentity, conversationId: string, messageId: number) {
  return prisma.$transaction(async db => {
    const { actor, conversation, joinedAt } = await authorizeConversation(db, identity, conversationId);
    if (conversation.kind !== "GROUP" || actor.role === "USER") {
      throw new EventChatError(403, "Only event staff can moderate group messages");
    }
    const message = await visibleMessage(db, conversationId, messageId, joinedAt);
    const removedAt = new Date();
    const result = await db.eventChatMessage.updateMany({
      where: { id: messageId, conversationId, removedAt: null },
      data: { removedAt, removedByRole: actor.role, removedById: actor.id },
    });
    return { messageId, removed: result.count === 1, removedAt, messageCreatedAt: message.createdAt };
  });
}
