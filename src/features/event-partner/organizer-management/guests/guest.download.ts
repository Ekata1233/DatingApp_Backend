import { randomBytes } from "node:crypto";
import type { NextFunction, Response } from "express";
import puppeteer from "puppeteer";
import { z } from "zod";
import { redis } from "../../../../lib/redis";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { prisma } from "../../../../prisma/prismaClient";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { getGuestListService, GuestListError } from "./guest.service";
import { guestListParamsSchema, guestListQuerySchema } from "./guest.validation";

const filters = guestListQuerySchema.omit({ page: true, limit: true }).extend({
  format: z.enum(["pdf", "csv"]).default("pdf"),
});
type Grant = {
  eventId: string;
  partner: NonNullable<PartnerRequest["partner"]>;
  query: z.infer<typeof filters>;
};
const ttl = 300;
const key = (ticket: string) => `guest-list-download:${ticket}`;

export async function guestDownloadAuth(req: PartnerRequest, res: Response, next: NextFunction) {
  res.set("Cache-Control", "private, no-store");
  const { ticket } = req.query;
  if (ticket === undefined) return partnerAuthMiddleware(req, res, next);

  const invalid = () => res.status(401).json({ success: false, message: "Invalid or expired guest list link" });
  if (typeof ticket !== "string" || !/^[a-f0-9]{64}$/.test(ticket)) return invalid();
  try {
    const grant = await redis.get<Grant>(key(ticket));
    if (!grant || grant.eventId !== req.params.eventId) return invalid();
    const account = await prisma.eventPartner.findUnique({
      where: { id: grant.partner.id },
      select: { sessionId: true, accountStatus: true, isPhoneVerified: true, deletedAt: true },
    });
    if (!account || account.deletedAt || account.accountStatus !== "ACTIVE" ||
        !account.isPhoneVerified || account.sessionId !== grant.partner.sessionId) return invalid();
    req.partner = grant.partner;
    res.locals.guestDownload = grant.query;
    next();
  } catch (error) {
    next(error);
  }
}

type List = Awaited<ReturnType<typeof getGuestListService>>;
const date = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});
const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function guestFile(list: List, format: "csv" | "pdf") {
  const headers = ["Guest", "Age", "Gender", "Booking number", "Ticket ID", "Type", "Status",
    "Booked (IST)", "Check-in (IST)", "Check-out (IST)", "Cancellation reason"];
  const rows = list.items.flatMap(booking => {
    const attendees = booking.ticketGuests.flatMap(ticket => ticket.guests.map((guest): typeof booking => ({
      ...booking, ...guest, ticketId: ticket.ticketId, ticketType: ticket.ticketType,
      status: booking.status === "CANCELLED" ? "CANCELLED" : guest.isNoShow ? "NO_SHOW"
        : guest.checkedInAt ? "CHECKED_IN" : "NOT_ARRIVED",
    })));
    return attendees.length ? attendees : [booking];
  }).map(g => [
    g.fullName, g.age, g.gender, g.bookingNumber, g.ticketId, g.ticketType, g.status,
    g.bookedAt, g.checkedInAt, g.checkedOutAt, g.cancellationReason,
  ].map(v => v instanceof Date ? date.format(v) : String(v ?? "")));

  if (format === "csv") {
    const quote = (v: string) => {
      const prefix = /^\s*[=+@-]/.test(v) ? "'" : "";
      return '"' + prefix + v.replace(/"/g, '""') + '"';
    };
    return "\uFEFF" + [headers, ...rows].map(row => row.map(quote).join(",")).join("\r\n");
  }

  const html = `<!doctype html><meta charset="utf-8"><title>Guest list</title>
    <style>
      body{font:11px/1.45 Arial,sans-serif;color:#173348;border-top:4px solid #08796c}
      h1{font-size:20px;margin-bottom:4px;overflow-wrap:anywhere}
      table{width:100%;border-collapse:collapse;margin-top:16px;font-size:10px}
      td,th{padding:6px;text-align:left;overflow-wrap:anywhere}
      th{background:#173348;color:white}tr{break-inside:avoid}
      tbody tr:nth-child(even){background:#eef6f4}
      td:first-child,td:nth-child(4){width:13%}
    </style>
    <h1>${escapeHtml(list.event.title ?? "Event")} &middot; Guest list</h1>
    ${date.format(list.event.startDateTime)} IST &nbsp; | &nbsp; ${rows.length} records
    &nbsp; | &nbsp; Filter &middot; ${escapeHtml(list.filters.type)}
    <table><thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(v => `<td>${escapeHtml(v) || "-"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setContent(html);
    return Buffer.from(await page.pdf({ format: "A4", landscape: true, printBackground: true,
      margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" } }));
  } finally {
    await browser.close();
  }
}

export async function downloadGuestList(req: PartnerRequest, res: Response) {
  const fail = (status: number, message: string) => res.status(status).json({ success: false, message });
  const partner = req.partner;
  if (!partner?.businessId || (partner.role !== "HOST" && partner.role !== "ORGANIZER")) {
    return fail(403, "Access denied");
  }
  const params = guestListParamsSchema.safeParse(req.params);
  const query = filters.safeParse(res.locals.guestDownload ?? req.query);
  if (!params.success) return fail(400, "Invalid event ID");
  if (!query.success) return fail(400, query.error.issues[0].message);
  const { eventId } = params.data;
  const { eventDateId, type, search, format } = query.data;
  const { businessId, role, id: partnerId } = partner;
  const fileName = `guest-list-${eventDateId}.${format}`;
  try {
    if (role === "ORGANIZER" && !await prisma.businessDetails.findFirst({
      where: { id: businessId, partnerId }, select: { id: true },
    })) return fail(403, "Access denied");

    const load = (page: number) => getGuestListService({
      partnerId, businessId, role, eventId, eventDateId, type, search,
      page, limit: res.locals.guestDownload ? 100 : 1,
    });
    const list = await load(1);
    if (!list.items.length) return fail(404, "No matching guests found");
    if (!res.locals.guestDownload) {
      const origin = process.env.NODE_ENV === "production" && process.env.PRODUCTION_URL
        ? new URL(process.env.PRODUCTION_URL).origin : `${req.protocol}://${req.get("host")}`;
      const url = new URL(origin);
      url.pathname = `${req.baseUrl}/${eventId}/guests/download`;
      const ticket = randomBytes(32).toString("hex");
      url.searchParams.set("ticket", ticket);
      const grant: Grant = { partner, eventId, query: query.data };
      await redis.set(key(ticket), grant, { ex: ttl });
      return res.json({ success: true, message: "Guest list download URL generated successfully",
        data: { downloadUrl: url.href, fileName, expiresIn: ttl } });
    }
    for (let page = 2; page <= list.pagination.totalPages; page++) {
      const batch = await load(page);
      list.items.push(...batch.items);
    }
    const file = await guestFile(list, format);
    return res.attachment(fileName).send(file);
  } catch (error) {
    if (error instanceof GuestListError) return fail(error.statusCode, error.message);
    console.error("Guest list download failed", error);
    return fail(500, "Failed to download guest list");
  }
}
