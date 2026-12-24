import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import { AppError } from "../../rose/AppError";
import type { ReportFilters, SendUserReportDTO } from "./user-report.validation";
import type { Reporter } from "./user-report.types";

async function validateIncidentAccess(input: SendUserReportDTO, reporter: Reporter) {
  const { hostId } = reporter;
  if (reporter.role === "HOST") {
    if (!hostId || !await prisma.host.findFirst({
      where: { id: hostId, partnerId: reporter.id, businessId: reporter.businessId, canReportIncidentSOS: true },
      select: { id: true },
    })) throw new AppError(403, "Host cannot report incidents");
  }


  let { eventId, eventDateId } = input;
  let guestId: string | null = null;
  if (input.ticketId) {
    const selected = input.userId ?? input.guestId;
    const ticket = await prisma.eventBookingTicket.findFirst({
      where: {
        ticketId: input.ticketId,
        cancelledAt: null,
        status: { notIn: ["CANCELLED", "NO_SHOW"] },
        booking: {
          eventId, eventDateId,
          event: { businessDetailsId: reporter.businessId },
          status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED", "ATTENDED", "COMPLETED"] },
        },
      },
      select: {
        checkedInAt: true,
        booking: { select: { eventId: true, eventDateId: true, userId: true } },
        guests: { select: { id: true, userId: true, checkedInAt: true, isNoShow: true } },
      },
    });
    const mismatch = new AppError(400, "Select a checked-in guest on this ticket");
    if (!ticket) throw mismatch;
    eventId = ticket.booking.eventId;
    eventDateId = ticket.booking.eventDateId;
    // Match the identity returned by getCheckedInUsers, including unlinked guests.
    if (ticket.guests.length) {
      const guest = ticket.guests.find(g => (g.userId ?? g.id) === selected &&
        !g.isNoShow && (ticket.checkedInAt || g.checkedInAt));
      if (!guest) throw mismatch;
      guestId = guest.userId;
    } else {
      if (!ticket.checkedInAt || ticket.booking.userId !== selected) throw mismatch;
      guestId = ticket.booking.userId;
    }
  }
  if (!eventId || !eventDateId) throw new AppError(400, "Event and date required");
  const date = await prisma.eventDate.findFirst({
    where: {
      id: eventDateId, eventId,
      event: {
        businessDetailsId: reporter.businessId, isDeleted: false, deletedAt: null,
        ...(reporter.role === "HOST" && {
          OR: [{ hostId }, { hosts: { some: { hostId, status: "ACTIVE", removedAt: null } } }],
        }),
      },
    },
    select: { id: true },
  });
  if (!date) throw new AppError(404, "Event date not found");

  const [storage] = await prisma.$queryRaw<{
    schema: string | null; hasTable: boolean; hasIncidentType: boolean; hasStatus: boolean;
  }[]>`
    SELECT current_schema() AS schema,
           to_regclass('event_incident_reports') IS NOT NULL AS "hasTable",
           to_regtype('"EventIncidentType"') IS NOT NULL AS "hasIncidentType",
           to_regtype('"ReportStatus"') IS NOT NULL AS "hasStatus"`;
  if (!storage?.hasTable || !storage.hasIncidentType || !storage.hasStatus) {
    const missing = [
      !storage?.hasTable && "table event_incident_reports",
      !storage?.hasIncidentType && "enum EventIncidentType",
      !storage?.hasStatus && "enum ReportStatus",
    ].filter(Boolean);
    console.error("[Incident report] PostgreSQL storage check failed", {
      schema: storage?.schema, missing,
    });
    throw new AppError(503, "Incident report storage is unavailable");
  }
  return { ...input, eventId, eventDateId, guestId };
}

async function insertIncident(input: Awaited<ReturnType<typeof validateIncidentAccess>>, reporter: Reporter, mediaUrls: string[]) {
  // Keep the validated ticket reference with the narrative on the existing schema.
  const details = input.ticketId ? `[Ticket: ${input.ticketId}]\n${input.details}` : input.details;
  const media = mediaUrls.length ? Prisma.sql`ARRAY[${Prisma.join(mediaUrls)}]::text[]` : Prisma.sql`ARRAY[]::text[]`;
  const [report] = await prisma.$queryRaw<{ id: string; userId: string | null; mediaUrls: string[]; status: string; createdAt: Date }[]>`
    INSERT INTO "event_incident_reports"
      ("id", "eventId", "eventDateId", "reportedById", "reportedByRole",
       "incidentType", "guestId", "details", "mediaUrls", "status", "createdAt", "updatedAt")
    VALUES
      (${randomUUID()}::uuid, ${input.eventId}::uuid, ${input.eventDateId}::uuid,
       ${reporter.id}::uuid, ${reporter.role}, ${input.incidentType}::"EventIncidentType",
       ${input.guestId}::uuid, ${details}, ${media}, 'PENDING', NOW(), NOW())
    RETURNING "id", "guestId" AS "userId", "mediaUrls", "status"::text AS status, "createdAt"`;
  return { ...report, ticketId: input.ticketId ?? null };
}

async function findOrganizerReports(organizerId: string, businessId: string, filters: ReportFilters) {
  const { page, limit, eventId, eventDateId, userId, ticketId, status } = filters;
  const where = {
    reportedById: organizerId, reportedByRole: "ORGANIZER",
    event: { businessDetailsId: businessId },
    eventId, eventDateId, guestId: userId, status,
    details: ticketId ? { startsWith: `[Ticket: ${ticketId}]\n` } : undefined,
  };
  return prisma.$transaction([
    prisma.eventIncidentReport.count({ where }),
    prisma.eventIncidentReport.findMany({
      where, skip: (page - 1) * limit, take: limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, eventId: true, eventDateId: true, event: { select: { title: true } },
        guestId: true, guest: { select: { full_name: true } },
        incidentType: true, details: true, mediaUrls: true, status: true,
        createdAt: true, updatedAt: true, reviewedAt: true,
      },
    }),
  ]);
}

export const UserReportRepository = { validateIncidentAccess, insertIncident, findOrganizerReports };
