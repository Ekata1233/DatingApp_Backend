import type { Response } from "express";
import type { PartnerRequest } from "../../../types/partnerAuth.types";
import { prisma } from "../../../prisma/prismaClient";
import { GuestListError, validateGuestListAccess } from "../organizer-management/guests/guest.service";
import { guestListParamsSchema, guestListQuerySchema } from "../organizer-management/guests/guest.validation";

const shareQuery = guestListQuerySchema.pick({ eventDateId: true }).partial();

export async function shareEventController(req: PartnerRequest, res: Response) {
  const fail = (code: number, message: string) => res.status(code).json({ success: false, message });
  const partner = req.partner;
  if (!partner?.id) return fail(401, "Unauthorized");
  const { businessId, role, id: partnerId } = partner;
  if (!businessId || (role !== "ORGANIZER" && role !== "HOST")) return fail(403, "Access denied");

  const params = guestListParamsSchema.safeParse(req.params);
  const query = shareQuery.safeParse(req.query);
  if (!params.success) return fail(400, "Invalid event ID");
  if (!query.success) return fail(400, "Invalid event date ID");
  const { eventId } = params.data;
  const { eventDateId } = query.data;

  try {
    await validateGuestListAccess({ partnerId, businessId, role, eventId });
    const event = await prisma.event.findFirst({
      where: {
        id: eventId, businessDetailsId: businessId, isDeleted: false, deletedAt: null,
        ...(role === "ORGANIZER" ? { businessDetails: { partnerId } } : {}),
      },
      select: {
        id: true, title: true, status: true,
        reactivations: {
          where: { status: "PUBLISHED" },
          orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
          take: 1, select: { id: true },
        },
      },
    });
    if (!event) return fail(404, "Event not found or access denied");
    // The public event page resolves the latest published reactivation first.
    const reactivationId = event.reactivations[0]?.id ?? null;
    if (!reactivationId && event.status !== "PUBLISHED") return fail(409, "Event is not published");

    const url = new URL(`https://www.welvors.com/events/${event.id}`);
    if (eventDateId) {
      const date = await prisma.eventDate.findFirst({
        where: { id: eventDateId, eventId, reactivationId, status: "SCHEDULED" },
        select: { id: true },
      });
      if (!date) return fail(404, "Event date unavailable");
      url.searchParams.set("eventDateId", date.id);
    }

    const title = event.title || "Welvors event";
    return res.json({
      success: true,
      message: "Event share link generated successfully",
      data: {
        eventId: event.id, eventDateId: eventDateId ?? null, title,
        shareUrl: url.href,
        shareText: `Check out ${title} on Welvors!\n${url.href}`,
      },
    });
  } catch (error) {
    if (error instanceof GuestListError) return fail(error.statusCode, error.message);
    console.error("Event share failed", error);
    return fail(500, "Failed to generate event share link");
  }
}
