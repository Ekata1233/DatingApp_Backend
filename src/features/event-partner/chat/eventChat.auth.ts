import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import authMiddleware from "../../../middleware/auth.middleware";
import { partnerAuthMiddleware } from "../../../middleware/partnerAuth.middleware";
import { PartnerRequest } from "../../../types/partnerAuth.types";

export type EventChatIdentity =
  | { role: "USER"; id: string }
  | { role: "HOST" | "ORGANIZER"; id: string; businessId: string };

type ChatRequest = PartnerRequest & { user?: { id: string } };

export function eventChatAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.split(" ")[1];
  const claims = token ? jwt.decode(token) : null;
  const partner = typeof claims === "object" && claims?.tokenType === "PARTNER";
  return (partner ? partnerAuthMiddleware : authMiddleware)(req, res, next);
}

export function chatIdentity(request: Request): EventChatIdentity | undefined {
  const { partner, user } = request as ChatRequest;
  if (partner?.role && partner.businessId) {
    return { role: partner.role, id: partner.id, businessId: partner.businessId };
  }
  if (user) return { role: "USER", id: user.id };
}

// Reuse the HTTP session and account checks for socket authentication.
export function authenticateChatSocket(token: string): Promise<EventChatIdentity | undefined> {
  return new Promise((resolve, reject) => {
    const req = { headers: { authorization: `Bearer ${token}` } } as Request;
    const res = {
      status: () => res,
      json: () => resolve(undefined),
    } as unknown as Response;
    Promise.resolve(eventChatAuth(req, res, error => {
      if (error) reject(error);
      else resolve(chatIdentity(req));
    })).catch(reject);
  });
}
