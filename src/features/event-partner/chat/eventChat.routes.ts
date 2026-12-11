import { Request, Response, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { chatIdentity, eventChatAuth, EventChatIdentity } from "./eventChat.auth";
import {
  EventChatError, listContacts, listConversations, listMessages, markRead, moderateMessage,
  openDirect, readReceipts, sendMessage,
} from "./eventChat.service";
import { notifyEventChat } from "./eventChat.socket.publisher";
import { messageBody, receiptBody, uuid } from "./eventChat.socket.validation";

const router = Router();
const eventDateParams = z.object({ eventDateId: uuid });
const conversationParams = z.object({ conversationId: uuid });
const messageId = z.coerce.number().int().min(1).max(2147483647);
const messageParams = conversationParams.extend({ messageId });
const actorSchema = z.object({ role: z.enum(["USER", "HOST", "ORGANIZER"]), id: uuid }).strict();
const limit = z.coerce.number().int().min(1).max(100).default(30);
const historyQuery = z.object({
  before: messageId.optional(),
  after: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(2147483647)).optional(),
  limit,
}).strict().refine(query => query.before === undefined || query.after === undefined, {
  message: "Use either before or after",
});
const pageQuery = z.object({ after: uuid.optional(), limit }).strict();

function chatHandler(handle: (req: Request, actor: EventChatIdentity, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      const actor = chatIdentity(req);
      if (!actor) throw new EventChatError(403, "An active event chat role is required");
      const data = await handle(req, actor, res);
      res.json({ success: true, data });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ success: false, message: "Invalid chat request", errors: error.issues });
      } else if (error instanceof EventChatError) {
        res.status(error.status).json({ success: false, message: error.message });
      } else {
        console.error("[EVENT CHAT]", error);
        res.status(500).json({ success: false, message: "Event chat request failed" });
      }
    }
  };
}

router.use(eventChatAuth);
router.use(rateLimit({
  windowMs: 60_000,
  limit: req => req.method === "GET" ? 120 : 40,
  keyGenerator: req => {
    const actor = chatIdentity(req);
    return actor ? `${actor.role}:${actor.id}:${req.method === "GET" ? "read" : "write"}` : "no-role";
  },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many event chat requests" },
}));

router.get("/event-dates/:eventDateId/conversations", chatHandler(async (req, actor) => {
  const { eventDateId } = eventDateParams.parse(req.params);
  const { after, limit } = pageQuery.parse(req.query);
  return listConversations(actor, eventDateId, after, limit);
}));

router.get("/event-dates/:eventDateId/contacts", chatHandler(async (req, actor) => {
  const { eventDateId } = eventDateParams.parse(req.params);
  const { after, limit } = pageQuery.parse(req.query);
  return listContacts(actor, eventDateId, after, limit);
}));

router.post("/event-dates/:eventDateId/direct", chatHandler(async (req, actor) => {
  const { eventDateId } = eventDateParams.parse(req.params);
  const { created, ...conversation } = await openDirect(actor, eventDateId, actorSchema.parse(req.body));
  if (created) notifyEventChat(conversation.id, { kind: "conversation" });
  return conversation;
}));

router.get("/conversations/:conversationId/messages", chatHandler(async (req, actor) => {
  const { conversationId } = conversationParams.parse(req.params);
  const { before, after, limit } = historyQuery.parse(req.query);
  return listMessages(actor, conversationId, before, limit, after);
}));

router.post("/conversations/:conversationId/messages", chatHandler(async (req, actor, res) => {
  const { conversationId } = conversationParams.parse(req.params);
  const result = await sendMessage(actor, conversationId, messageBody.parse(req.body));
  if (result.created) notifyEventChat(conversationId, { kind: "message", message: result.message });
  res.status(result.created ? 201 : 200);
  return result.message;
}));

router.patch("/conversations/:conversationId/read", chatHandler(async (req, actor) => {
  const { conversationId } = conversationParams.parse(req.params);
  const { messageId } = receiptBody.parse(req.body);
  const { changed, lastMessageId, actor: reader, messageCreatedAt } = await markRead(actor, conversationId, messageId);
  if (changed) notifyEventChat(conversationId, { kind: "read", reader, lastMessageId, messageCreatedAt });
  return { lastMessageId };
}));

router.get("/conversations/:conversationId/messages/:messageId/receipts", chatHandler(async (req, actor) => {
  const { conversationId, messageId } = messageParams.parse(req.params);
  return readReceipts(actor, conversationId, messageId);
}));

router.delete("/conversations/:conversationId/messages/:messageId", chatHandler(async (req, actor) => {
  const { conversationId, messageId } = messageParams.parse(req.params);
  const result = await moderateMessage(actor, conversationId, messageId);
  const { removed, removedAt, messageCreatedAt } = result;
  if (removed) notifyEventChat(conversationId, { kind: "moderation", messageId, removedAt, messageCreatedAt });
  return { messageId, removed };
}));

export default router;
