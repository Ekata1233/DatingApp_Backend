import { randomBytes } from "node:crypto";
import type { NextFunction, Response } from "express";
import { redis } from "../../../../lib/redis";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { prisma } from "../../../../prisma/prismaClient";
import type { AuthenticatedPartner, PartnerRequest } from "../../../../types/partnerAuth.types";

const expiresIn = 300;
const key = (token: string) => `invoice-download:${token}`;

interface InvoiceGrant {
  partner: AuthenticatedPartner;
  eventDateId: string | null;
  search?: string;
}

export async function invoiceLink(req: PartnerRequest, grant: InvoiceGrant) {
  const token = randomBytes(32).toString("hex");
  const origin = process.env.NODE_ENV === "production" && process.env.PRODUCTION_URL
    ? new URL(process.env.PRODUCTION_URL).origin
    : `${req.protocol}://${req.get("host")}`;
  const path = grant.eventDateId ? `invoice/${grant.eventDateId}` : "invoices";
  const url = new URL(origin);
  url.pathname = `${req.baseUrl}/${path}/download`;
  url.searchParams.set("ticket", token);
  await redis.set(key(token), grant, { ex: expiresIn });
  return {
    downloadUrl: url.href,
    fileName: grant.eventDateId ? `invoice-${grant.eventDateId}.pdf` : "guest-invoices.zip",
    expiresIn,
  };
}

export async function invoiceDownloadAuth(req: PartnerRequest, res: Response, next: NextFunction) {
  res.set("Cache-Control", "private, no-store");
  const ticket = req.query.ticket;
  if (ticket === undefined) return partnerAuthMiddleware(req, res, next);

  const invalid = () => res.status(401).json({ success: false, message: "Invalid or expired invoice link" });
  if (typeof ticket !== "string" || !/^[a-f0-9]{64}$/.test(ticket)) return invalid();
  try {
    const grant = await redis.get<InvoiceGrant>(key(ticket));
    if (!grant || grant.eventDateId !== (req.params.eventDateId ?? null)) return invalid();
    const account = await prisma.eventPartner.findUnique({
      where: { id: grant.partner.id },
      select: { sessionId: true, accountStatus: true, isPhoneVerified: true, deletedAt: true },
    });
    if (!account || account.deletedAt || account.accountStatus !== "ACTIVE" ||
        !account.isPhoneVerified || account.sessionId !== grant.partner.sessionId) return invalid();
    req.partner = grant.partner;
    res.locals.invoiceGrant = grant;
    next();
  } catch (error) {
    next(error);
  }
}
