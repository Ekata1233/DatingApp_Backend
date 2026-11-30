import type { Response } from "express";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { EventPayoutServiceError } from "../../events/payout/eventPayout.types";
import { getOrganizerPayoutDetails, getOrganizerPayouts } from "./payout.service";
import { organizerPayoutDetailsParamsSchema, organizerPayoutQuerySchema } from "./payout.validation";

export async function getOrganizerPayoutsController(req: PartnerRequest, res: Response) {
  const partner = req.partner;
  if (!partner?.businessId) {
    return res.status(403).json({ success: false, message: "Organizer business not found" });
  }

  const query = organizerPayoutQuerySchema.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({ success: false, message: query.error.issues[0].message });
  }

  try {
    const data = await getOrganizerPayouts(partner.id, partner.businessId, query.data);
    return res.json({ success: true, data });
  } catch (error) {
    if (error instanceof EventPayoutServiceError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error("Get organizer payouts error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch payouts" });
  }
}

export async function getOrganizerPayoutDetailsController(req: PartnerRequest, res: Response) {
  const partner = req.partner;
  if (!partner?.businessId) {
    return res.status(403).json({ success: false, message: "Organizer business not found" });
  }

  const params = organizerPayoutDetailsParamsSchema.safeParse(req.params);
  if (!params.success) {
    return res.status(400).json({ success: false, message: params.error.issues[0].message });
  }

  try {
    const data = await getOrganizerPayoutDetails(partner.id, partner.businessId, params.data.eventDateId);
    return res.json({ success: true, data });
  } catch (error) {
    if (error instanceof EventPayoutServiceError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error("Get organizer payout details error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch payout details" });
  }
}
