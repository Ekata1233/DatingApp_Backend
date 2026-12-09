import { z } from "zod";

export const uuid = z.string().uuid().transform(id => id.toLowerCase());
export const handshakeToken = z.string().min(1).max(4096);
export const subscription = z.object({ eventDateIds: z.array(uuid).max(10) }).strict();
export const conversationPayload = z.object({ conversationId: uuid }).strict();
export const messageBody = z.object({ clientId: uuid, text: z.string().trim().min(1).max(4000) }).strict();
export const sendPayload = conversationPayload.extend(messageBody.shape);
export const receiptBody = z.object({ messageId: z.number().int().min(1).max(2147483647) }).strict();
export const receiptPayload = conversationPayload.extend(receiptBody.shape);
