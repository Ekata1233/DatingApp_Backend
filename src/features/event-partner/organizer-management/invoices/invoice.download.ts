import type { Response } from "express";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import puppeteer, { type Page } from "puppeteer";
import { prisma } from "../../../../prisma/prismaClient";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { getGuestInvoiceDetailsService, getGuestInvoicesService, getWelvorsInvoicesService } from "./invoice.service";
import type { GuestInvoiceDetailsResponse } from "./invoice.types";
import { guestInvoiceDetailsParamsSchema, invoiceQuerySchema, welvorsInvoiceQuerySchema } from "./invoice.validation";
import { invoiceZip } from "./invoice.zip";
import { invoiceLink } from "./invoice.link";
import { getGuestListService, GuestListError } from "../guests/guest.service";

const date = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const escapeText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const monthlyDownload = welvorsInvoiceQuerySchema.required();

export async function downloadWelvorsInvoice(req: PartnerRequest, res: Response) {
  const fail = (status: number, message: string) => res.status(status).json({ success: false, message });
  res.set("Cache-Control", "private, no-store");
  const partner = req.partner;
  if (!partner?.id || !partner.businessId || partner.role !== "ORGANIZER") {
    return fail(403, "Organizer access is required");
  }
  const query = monthlyDownload.safeParse(req.query);
  if (!query.success || req.query.year === undefined) {
    return fail(400, "Provide a month (1–12) and year (2020–2100)");
  }
  const { month, year } = query.data;
  try {
    const business = await prisma.businessDetails.findFirst({
      where: { id: partner.businessId, partnerId: partner.id },
      select: { id: true },
    });
    if (!business) return fail(403, "Access denied to this business");
    const summary = await getWelvorsInvoicesService(business.id, { month, year });
    const item = summary?.items.find(row => row.month === month && row.year === year);
    if (!summary || !item) return fail(404, "Invoice summary not found");

    const { organizer } = summary;
    const amount = (value: number | null) => value == null ? "—" : `INR ${money.format(value)}`;
    const rate = (value: number | null) => value == null ? "" : ` (${value}%)`;
    const chrome = process.platform === "win32" && process.env.ProgramFiles
      ? join(process.env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe")
      : undefined;
    const browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || (chrome && existsSync(chrome) ? chrome : undefined),
    });
    try {
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setContent(`<!doctype html><meta charset="utf-8">
        <style>
          body{font:14px/1.6 Arial,sans-serif;color:#192f42;overflow-wrap:anywhere}
          header,footer{border-top:3px solid #08796c;padding-top:14px}
          strong{color:#08796c;font-size:20px} span{float:right;color:#08796c;font-weight:bold}
          h1{margin:35px 0 0;font-size:26px} p{margin:4px 0 24px}
          table{width:100%;border-collapse:collapse;margin:32px 0}
          td{border-bottom:1px solid #dce4ea;padding:12px}td+td{text-align:right}
          tr:last-child{background:#e9f6f3;font-weight:bold}footer{font-size:12px;color:#465e70}
        </style>
        <header><span>${item.status}</span><strong>${escapeText(summary.supplierBrandName)}</strong>
        <br>${escapeText(summary.supplierName)}</header>
        <h1>Invoice summary · ${escapeText(item.monthLabel)}</h1>
        <p>Invoice number: ${escapeText(item.invoiceNumber ?? "Pending")}<br>
        ${item.issuedAt ? "Issued: " + date.format(item.issuedAt) : "Expected issue date: " + escapeText(item.expectedIssueDate)}</p>
        <b>Organizer</b>
        <p>${escapeText(organizer.legalName || organizer.brandName || organizer.businessId)}
        <br>GSTIN: ${escapeText(organizer.gstin || "—")}</p>
        <table>
          <tr><td>Events</td><td>${item.eventCount}</td></tr>
          <tr><td>Commission${rate(item.commissionPercentage)}</td><td>${amount(item.commissionAmount)}</td></tr>
          <tr><td>GST${rate(item.gstPercentage)}</td><td>${amount(item.gstAmount)}</td></tr>
          <tr><td>Invoice total</td><td>${amount(item.invoiceTotal)}</td></tr>
        </table>
        <footer>This monthly summary is not an issued tax invoice. A dash indicates unavailable information.</footer>`);
      const pdf = await page.pdf({
        format: "A4", printBackground: true,
        margin: { top: "20mm", bottom: "20mm", left: "18mm", right: "18mm" },
      });
      return res.attachment(`welvors-invoice-${year}-${String(month).padStart(2, "0")}.pdf`).send(Buffer.from(pdf));
    } finally {
      await browser.close();
    }
  } catch (error) {
    console.error("Welvors invoice download failed", error);
    if (!res.headersSent) return fail(500, "Failed to download Welvors invoice");
  }
}

async function loadDate(businessId: string, id: string) {
  const result = await getGuestInvoiceDetailsService(businessId, id, { page: 1, limit: 100 });
  if (!result) return null;
  for (let page = 2; page <= result.pagination.totalPages; page++) {
    const next = await getGuestInvoiceDetailsService(businessId, id, { page, limit: 100 });
    if (!next) throw new Error("Invoice date unavailable");
    result.invoices.push(...next.invoices);
  }
  return result;
}

async function guestAppendix(partnerId: string, businessId: string, data: GuestInvoiceDetailsResponse) {
  const load = (page: number) => getGuestListService({
    partnerId, businessId, role: "ORGANIZER", eventId: data.eventId,
    eventDateId: data.eventDateId, type: "all", page, limit: 100,
  });
  const first = await load(1);
  const { event, counts, genderCounts, checkInProgress, permissions } = first;
  const fields = (values: Record<string, unknown>) =>
    Object.entries(values).map(([label, value]) => {
      const text = value == null ? "-" : value instanceof Date ? date.format(value) + " IST"
        : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);
      return `<div><small>${label}</small>${escapeText(text)}</div>`;
    }).join("");

  const sections = [`<section class="guests"><h1>Guest list &middot; ${escapeText(event.title ?? "Event")}</h1>
    <article>${fields({
      "Event ID": event.id, "Event date ID": event.eventDateId, "Event status": event.status,
      "Date status": event.eventDateStatus, Duration: event.eventDurationType, Trip: event.tripType,
      Venue: event.venueName, Address: event.venueAddress, Start: event.startDateTime,
      End: event.endDateTime, "Gates open": event.gateOpensAt, "Event time zone": event.timezone,
      Capacity: event.totalGuestCapacity, "Check-in open": event.isCheckInOpen,
      "Can view guests": permissions.canViewGuestList, "Can check in guests": permissions.canCheckInGuests,
    })}</article>
    <h2>Attendance &middot; ${escapeText(checkInProgress.label)} (${checkInProgress.percentage}%)</h2>
    <article>${fields({
      Guests: counts.all, "Booked tickets": counts.bookedTickets, Booked: counts.booked,
      "Checked in": counts.checkedIn, "Not arrived": counts.notArrived, Cancelled: counts.cancelled,
      "No show": counts.noShow, Women: genderCounts.women, Men: genderCounts.men,
      Other: genderCounts.other, Unknown: genderCounts.unknown,
    })}</article>`];
  let batch = first;
  for (;;) {
    for (const guest of batch.items) {
      sections.push(`<article><strong>${escapeText(guest.fullName)} &middot; ${escapeText(guest.bookingNumber)}</strong>
        ${fields({
          Ticket: guest.ticketType, Status: guest.status, Attendance: guest.attendanceLabel,
          Cancellation: guest.cancellationReason, Age: guest.age, Gender: guest.gender,
          Initials: guest.initials, "Primary guest": guest.isPrimaryGuest,
          "First Welvors event": guest.isFirstWelvorsEvent, Booked: guest.bookedAt,
          "Booking label": guest.bookedLabel, "Can check in": guest.canCheckIn,
          "Checked in": guest.isCheckedIn, "Check-in time": guest.checkedInAt,
          "Check-out time": guest.checkedOutAt, "Guest ID": guest.id, "User ID": guest.userId,
          "Booking ID": guest.bookingId, "Booking ticket ID": guest.bookingTicketId, "Ticket ID": guest.ticketId,
        })}</article>`);
    }
    if (!batch.pagination.hasNextPage) break;
    batch = await load(batch.pagination.page + 1);
  }
  return sections.join("") + "</section>";
}

async function renderPdf(page: Page, data: GuestInvoiceDetailsResponse, organizer: string, appendix = "") {
  const rows = data.invoices.map(i => `
    <tr><td><b>${escapeText(i.bookingNumber)}</b><br>${date.format(i.bookingDate)}</td>
    <td>${escapeText(i.guestName)}</td>
    <td>${money.format(i.totalAmount)}</td><td>${money.format(i.gstAmount)}</td>
    <td>${money.format(i.paidAmount)}</td><td>${money.format(i.refundAmount)}</td>
    <td>${escapeText(i.refundStatus)}</td></tr>`).join("");

  await page.setContent(`<!doctype html><meta charset="utf-8">
    <style>
      body{font:12px/1.5 Arial,sans-serif;color:#203448}
      h1{font-size:24px;margin:6px 0} header{border-top:4px solid #08796c;padding:14px 0;overflow-wrap:anywhere}
      table{width:100%;border-collapse:collapse;font-size:11px}
      th{background:#203448;color:white}th,td{text-align:right;padding:9px 6px;border-bottom:1px solid #dae2e7}
      :is(td,th):nth-child(-n+2){text-align:left;width:19%;overflow-wrap:anywhere}
      tr{break-inside:avoid}tbody tr:nth-child(even){background:#f1f7f6}
      .guests{break-before:page;overflow-wrap:anywhere}
      .guests article{display:grid;grid-template-columns:repeat(4,1fr);gap:8px 14px;
        break-inside:avoid;border-top:2px solid #08796c;background:#f1f7f6;padding:12px;margin:12px 0;font-size:11px}
      .guests strong{grid-column:1/-1;font-size:14px}
      .guests small{display:block;color:#406668;text-transform:uppercase}
    </style>
    <header>GUEST INVOICES &nbsp; / &nbsp; ${escapeText(organizer)}
      <h1>${escapeText(data.eventTitle || "Event")}</h1>
      ${date.format(data.eventDate)} IST &nbsp; | &nbsp; ${data.invoices.length} invoices
      &nbsp; | &nbsp; ${data.refundedBookingCount} refunded &nbsp; | &nbsp; Amounts in INR
    </header>
    <table><thead><tr><th>Booking / IST</th><th>Guest</th><th>Total</th><th>GST</th>
    <th>Paid</th><th>Refund</th><th>Refund status</th></tr></thead><tbody>${rows}</tbody></table>${appendix}`);
  return Buffer.from(await page.pdf({
    format: "A4", landscape: true, printBackground: true,
    margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" },
  }));
}

export async function downloadGuestInvoices(req: PartnerRequest, res: Response) {
  const fail = (status: number, message: string) => res.status(status).json({ success: false, message });
  try {
    const partner = req.partner;
    if (!partner?.id || !partner.businessId || partner.role !== "ORGANIZER") {
      return fail(403, "Organizer access is required");
    }
    const businessId = partner.businessId;
    const single = req.params.eventDateId !== undefined;
    if (single && !guestInvoiceDetailsParamsSchema.safeParse(req.params).success) {
      return fail(400, "Invalid event date ID");
    }
    const query = invoiceQuerySchema.safeParse({
      type: req.query.type ?? "guest", search: req.query.search,
    });
    if (!query.success || query.data.type !== "guest") {
      return fail(400, "Expected guest invoices and an optional search of up to 100 characters");
    }
    const business = await prisma.businessDetails.findFirst({
      where: { id: businessId, partnerId: partner.id },
      select: { legalName: true, brandName: true, gstNumber: true },
    });
    if (!business) return fail(403, "Access denied to this business");
    const organizer = [business.legalName || business.brandName, business.gstNumber]
      .filter(Boolean).join(" / ");

    const search = res.locals.invoiceGrant ? res.locals.invoiceGrant.search : query.data.search;
    const list = (page: number) => getGuestInvoicesService(businessId, {
      page, limit: 50, invoiceLimit: 1, search,
    });
    if (!res.locals.invoiceGrant) {
      const eventDateId = single ? String(req.params.eventDateId) : null;
      const available = eventDateId
        ? (await getGuestInvoiceDetailsService(businessId, eventDateId, { page: 1, limit: 1 }))?.invoices.length
        : (await getGuestInvoicesService(businessId, { page: 1, limit: 1, invoiceLimit: 1, search }))?.items.length;
      if (!available) return fail(404, "No invoices found");
      const data = await invoiceLink(req, { partner, eventDateId, search });
      return res.json({ success: true, message: "Invoice download URL fetched successfully", data });
    }
    const detail = single ? await loadDate(businessId, String(req.params.eventDateId)) : null;
    const first = single ? null : await list(1);
    if (!detail?.invoices.length && !first?.items.length) return fail(404, "No invoices found");

    const appendix = detail ? await guestAppendix(partner.id, businessId, detail) : "";
    const browser = await puppeteer.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      res.set("Cache-Control", "private, no-store");
      if (detail) {
        const pdf = await renderPdf(page, detail, organizer, appendix);
        return res.attachment(`invoice-${detail.eventDateId}.pdf`).send(pdf);
      }

      async function* files() {
        let batch = first;
        while (batch) {
          for (const item of batch.items) {
            if (res.destroyed) return;
            const data = await loadDate(businessId, item.eventDateId);
            if (!data) throw new Error("Invoice date unavailable");
            yield {
              name: `invoice-${item.eventDateId}.pdf`,
              pdf: await renderPdf(page, data, organizer),
            };
          }
          if (!batch.pagination.hasNextPage) break;
          batch = await list(batch.pagination.page + 1);
          if (!batch) throw new Error("Invoice list unavailable");
        }
      }
      res.attachment("guest-invoices.zip");
      await pipeline(invoiceZip(files()), res);
    } finally {
      await browser.close();
    }
  } catch (error) {
    if (error instanceof GuestListError) return fail(error.statusCode, error.message);
    if (res.destroyed) return;
    console.error("Invoice download failed", error);
    if (res.headersSent) return res.destroy();
    res.removeHeader("Content-Disposition");
    return fail(500, "Failed to download invoices");
  }
}
