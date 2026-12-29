import type { Response } from "express";
import puppeteer from "puppeteer";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { EventPayoutServiceError } from "../../events/payout/eventPayout.types";
import { getOrganizerPayoutDetails, getOrganizerPayouts } from "./payout.service";
import { organizerPayoutDetailsParamsSchema, organizerPayoutQuerySchema } from "./payout.validation";
import { payoutLink } from "./payout.link";

type Statement = Awaited<ReturnType<typeof getOrganizerPayoutDetails>>;
type History = Awaited<ReturnType<typeof getOrganizerPayouts>>;

function csvRow(...values: unknown[]) {
  return values.map(value => {
    const text = value instanceof Date ? value.toISOString() : String(value ?? "");
    // Keep event names from being interpreted as spreadsheet formulas.
    const prefix = typeof value === "string" && /^\s*[=+@-]/.test(text) ? "'" : "";
    return '"' + prefix + text.replace(/"/g, '""') + '"';
  }).join(",") + "\r\n";
}

async function historyFile(first: History, load: (page: number) => Promise<History>, format: "csv" | "pdf") {
  const pdf = format === "pdf";
  const amount = (n: number | null) => n == null ? "-" : n.toLocaleString("en-IN", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  const time = (d: Date | null) => d ? d.toISOString().slice(0, 16).replace("T", " ") : "-";
  const rows: string[] = pdf ? [] : ["\uFEFF", csvRow("Event ID", "Event date ID", "Event", "Start UTC", "End UTC",
    "Time zone", "Status", "Tickets sold", "Capacity", "Gross ticket sales", "Refund count",
    "Refund amount", "Welvors fees and tax", "Estimated payout", "Currency", "Scheduled UTC", "Paid UTC")];
  let batch = first;
  for (;;) {
    for (const section of batch.sections) {
      for (const item of section.items) {
        if (pdf) {
          rows.push(`<tr><td><b>${escape(item.title)}</b><br><small>${escape(item.eventDateId)}</small></td>
            <td>${time(item.startDateTime)}<br>${time(item.endDateTime)}</td>
            <td>${escape(item.status)}</td><td>${item.tickets.sold} / ${item.tickets.guestCapacity ?? "-"}</td>
            <td>${amount(item.grossTicketSales)}</td><td>${amount(item.guestRefunds.amount)} (${item.guestRefunds.count})</td>
            <td>${amount(item.welvorsFeeAndTax)}</td><td><b>${amount(item.estimatedPayout)}</b></td>
            <td>${time(item.scheduledPayoutAt)}<br>${time(item.paidAt)}</td></tr>`);
          continue;
        }
        rows.push(csvRow(item.eventId, item.eventDateId, item.title, item.startDateTime, item.endDateTime,
          item.timezone, item.status, item.tickets.sold, item.tickets.guestCapacity, item.grossTicketSales,
          item.guestRefunds.count, item.guestRefunds.amount, item.welvorsFeeAndTax, item.estimatedPayout,
          batch.currency, item.scheduledPayoutAt, item.paidAt));
      }
    }
    if (!batch.pagination.hasMore) break;
    batch = await load(batch.pagination.page + 1);
  }
  if (!pdf) return rows.join("");
  return renderPdf(`<!doctype html><meta charset="utf-8"><title>Payout history</title>
    <style>
      body{font:11px/1.5 Arial,sans-serif;color:#173348;border-top:4px solid #08796c}
      h1{margin-bottom:0}table{width:100%;border-collapse:collapse;margin-top:16px}
      th,td{padding:7px;text-align:right}th{background:#173348;color:white}
      tr{break-inside:avoid}tbody tr:nth-child(even){background:#eef6f4}
      :is(th,td):nth-child(-n+3){text-align:left}td:first-child{width:22%;overflow-wrap:anywhere}
      small{font-size:9px;color:#456}
    </style>
    <h1>Payout history</h1>${first.pagination.total} event dates &nbsp; | &nbsp; Amounts in ${escape(first.currency)} &nbsp; | &nbsp; Times in UTC
    <table><thead><tr><th>Event / Date ID</th><th>Start / End</th><th>Status</th><th>Sold / Capacity</th>
    <th>Gross sales</th><th>Refunds (count)</th><th>Fees and tax</th><th>Estimated payout</th>
    <th>Scheduled / Paid</th></tr></thead><tbody>${rows.join("")}</tbody></table>`, true);
}

const escape = (v: unknown) => String(v ?? "-")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function statementPdf(data: Statement) {
  const { breakdown: b, tickets: t, payout } = data;
  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
  });
  const money = (n: number | null) => n == null ? "-" : n.toLocaleString("en-IN", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  const cell = (v: unknown) => escape(v instanceof Date ? date.format(v) : v);
  const table = (headers: string[], rows: unknown[][]) => `
    <table><thead><tr>${headers.map(h => `<th>${escape(h)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(v => `<td>${cell(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const html = `<!doctype html><meta charset="utf-8"><title>Payout statement</title>
    <style>
      body{font:12px/1.45 Arial,sans-serif;color:#173348;overflow-wrap:anywhere}
      header{border-top:4px solid #08796c;padding-top:12px} h1{margin:4px 0;font-size:23px}
      h2{font-size:15px;margin:16px 0 6px;break-after:avoid;color:#086456}
      table{width:100%;border-collapse:collapse} th,td{padding:6px;text-align:left}
      th{background:#173348;color:white}tr{break-inside:avoid}tr:nth-child(even){background:#eef6f4}
      td:last-child,th:last-child{text-align:right}small{color:#456}
    </style>
    <header>PAYOUT STATEMENT &nbsp; / &nbsp; ${escape(data.status)} &nbsp; / &nbsp; ${escape(data.currency)}
    <h1>${escape(data.title)}</h1>${cell(data.startDateTime)} &ndash; ${cell(data.endDateTime)} (IST)
    <br><small>Event date ID &nbsp; ${escape(data.eventDateId)} &nbsp; | &nbsp; All times in IST</small></header>
    <h2>${payout.isEstimated ? "Estimated payout" : "Payout"} &nbsp; ${money(payout.amount)}</h2>
    Cycle &nbsp; ${escape(payout.cycle)} &nbsp; | &nbsp; Scheduled &nbsp; ${cell(payout.scheduledPayoutAt)}
    &nbsp; | &nbsp; Paid &nbsp; ${cell(payout.paidAt)}
    <h2>Sales, refunds and taxes</h2>
    ${table(["Item", "Count or rate", "Amount"], [
      ["Ticket sales", b.ticketSales.count, money(b.ticketSales.amount)],
      ["Guest refunds", b.guestRefunds.count, money(b.guestRefunds.amount)],
      ...[b.tds, b.gstTCS, b.welvorsCommission, b.gstOnCommission].map(x => [x.label, x.percentage + "%", money(x.amount)]),
      ["Ticket GST", b.ticketGST.percentage + "%", money(b.ticketGST.amount)],
      ["Earnings per ticket", null, money(t.earningsPerTicket)],
      ...(data.projectedPayout == null ? [] : [["Projected payout at capacity", null, money(data.projectedPayout)]]),
    ])}
    <h2>Tickets</h2>
    ${table(["Capacity", "Booked", "Attended", "No shows", "Cancelled", "Seats left", "Occupancy"],
      [[t.guestCapacity, t.booked, t.attended, t.noShows, t.guestCancellations, t.seatsLeft,
        t.occupancyPercentage == null ? null : t.occupancyPercentage + "%"]])}
    ${data.timeline.length ? "<h2>Timeline</h2>" + table(["Step", "Date", "Status"],
      data.timeline.map(s => [s.label, s.at, s.status])) : ""}
    <h2>Refund policy</h2>${escape(data.refundPolicy.type)} &nbsp; ${escape(data.refundPolicy.description)}
    ${data.cancellations.length ? "<h2>Guest cancellations</h2>" + table(
      ["Guest", "Cancelled", "Ticket amount", "Refund", "Status"],
      data.cancellations.map(c => [c.guestName, c.cancelledAt, money(c.ticketAmount), money(c.refundedAmount), c.refundStatus])) : ""}`;
  return renderPdf(html);
}

async function renderPdf(html: string, landscape = false) {
  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setContent(html);
    return Buffer.from(await page.pdf({ format: "A4", landscape, printBackground: true,
      margin: { top: "14mm", right: "14mm", bottom: "14mm", left: "14mm" } }));
  } finally {
    await browser.close();
  }
}

export async function downloadPayout(req: PartnerRequest, res: Response) {
  const fail = (status: number, message: string) => res.status(status).json({ success: false, message });
  const partner = req.partner;
  if (!partner?.businessId || partner.role !== "ORGANIZER") return fail(403, "Organizer access required");
  const { id, businessId } = partner;
  const params = organizerPayoutDetailsParamsSchema.safeParse(req.params);
  if (req.params.eventDateId !== undefined && !params.success) return fail(400, "Invalid event date ID");
  const eventDateId = params.success ? params.data.eventDateId : null;
  const grant = res.locals.payoutGrant;
  const format = eventDateId ? "pdf" : grant ? grant.format ?? "csv" : req.query.format ?? "csv";
  if (format !== "csv" && format !== "pdf") return fail(400, "Format must be csv or pdf");
  const query = organizerPayoutQuerySchema.safeParse(grant ?? (eventDateId ? {} : req.query));
  if (!query.success) return fail(400, query.error.issues[0].message);
  const { status } = query.data;
  try {
    const load = (page: number) => getOrganizerPayouts(id, businessId, { status, page, limit: grant ? 100 : 1 });
    if (eventDateId) {
      const detail = await getOrganizerPayoutDetails(id, businessId, eventDateId);
      if (grant) {
        const pdf = await statementPdf(detail);
        return res.attachment(`payout-${eventDateId}.pdf`).send(pdf);
      }
    } else {
      const first = await load(1);
      if (!first.pagination.total) return fail(404, "No payouts found");
      if (grant) {
        const file = await historyFile(first, load, format);
        return res.attachment(`payout-history.${format}`).send(file);
      }
    }
    const data = await payoutLink(req, { partner, eventDateId, status, format });
    return res.json({ success: true, message: "Payout download URL fetched successfully", data });
  } catch (error) {
    if (error instanceof EventPayoutServiceError) return fail(error.statusCode, error.message);
    console.error("Payout download failed", error);
    return fail(500, "Failed to generate payout download");
  }
}
