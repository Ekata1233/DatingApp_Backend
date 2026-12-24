import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import { AppError } from "../../rose/AppError";
import type { SendUserReportDTO } from "./user-report.validation";
import type { Reporter } from "./user-report.types";

async function validateIncidentAccess(input: SendUserReportDTO, reporter: Reporter) {
  const { eventId, eventDateId, guestId } = input;
  const { hostId } = reporter;
  if (reporter.role === "HOST") {
    if (!hostId || !await prisma.host.findFirst({
      where: { id: hostId, partnerId: reporter.id, businessId: reporter.businessId, canReportIncidentSOS: true },
      select: { id: true },
    })) throw new AppError(403, "Host cannot report incidents");
  }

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

  if (guestId) {
    const booking = await prisma.eventBooking.findFirst({
      where: {
        eventId, eventDateId,
        status: { in: ["CONFIRMED", "PARTIALLY_CANCELLED", "ATTENDED", "COMPLETED"] },
        OR: [
          { userId: guestId },
          { tickets: { some: { guests: { some: { userId: guestId } } } } },
        ],
      },
      select: { id: true },
    });
    if (!booking) throw new AppError(400, "Guest must be a user booked for this event date");
  }

  const [storage] = await prisma.$queryRaw<{ ready: boolean }[]>`
    SELECT to_regclass('event_incident_reports') IS NOT NULL AS ready`;
  if (!storage?.ready) throw new AppError(503, "Incident report storage is unavailable");
}

// The incident model is not part of the current generated Prisma client.
async function insertIncident(input: SendUserReportDTO, reporter: Reporter, mediaUrls: string[]) {
  const media = mediaUrls.length ? Prisma.sql`ARRAY[${Prisma.join(mediaUrls)}]::text[]` : Prisma.sql`ARRAY[]::text[]`;
  const [report] = await prisma.$queryRaw<{ id: string; status: string; createdAt: Date }[]>`
    INSERT INTO "event_incident_reports"
      ("id", "eventId", "eventDateId", "reportedById", "reportedByRole",
       "incidentType", "guestId", "details", "mediaUrls", "status", "createdAt", "updatedAt")
    VALUES
      (${randomUUID()}::uuid, ${input.eventId}::uuid, ${input.eventDateId}::uuid,
       ${reporter.id}::uuid, ${reporter.role}, ${input.incidentType}::"EventIncidentType",
       ${input.guestId ?? null}::uuid, ${input.details}, ${media}, 'PENDING', NOW(), NOW())
    RETURNING "id", "status"::text AS status, "createdAt"`;
  return report;
}

export const UserReportRepository = { validateIncidentAccess, insertIncident };
