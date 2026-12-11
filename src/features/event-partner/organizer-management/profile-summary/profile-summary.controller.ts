import type { Response } from "express";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { getOrganizerProfileSummary } from "./profile-summary.service";

export async function getOrganizerProfileSummaryController(req: PartnerRequest, res: Response) {
  const partner = req.partner;
  if (!partner?.businessId) {
    return res.status(403).json({ success: false, message: "Organizer business not found" });
  }

  try {
    const data = await getOrganizerProfileSummary(partner.id, partner.businessId);
    if (!data) {
      return res.status(403).json({ success: false, message: "Access denied to this business" });
    }
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Get organizer profile summary error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch organizer profile summary" });
  }
}
