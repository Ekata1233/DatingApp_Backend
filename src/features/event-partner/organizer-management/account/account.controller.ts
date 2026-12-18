import { Response } from "express";
import { PartnerRequest } from "../../../../types/partnerAuth.types";
import { softDeleteOrganizer } from "./account.service";

export async function deleteOrganizerAccount(req: PartnerRequest, res: Response) {
  const partner = req.partner;
  if (!partner) {
    return res.status(401).json({ success: false, message: "Partner authentication required" });
  }
  if (partner.role === "HOST") {
    return res.status(403).json({ success: false, message: "Organizer access required" });
  }

  try {
    const deleted = await softDeleteOrganizer(partner);
    if (!deleted) {
      return res.status(403).json({ success: false, message: "No active organizer account for this session" });
    }
    return res.json({ success: true, message: "Organizer account deleted successfully" });
  } catch (error) {
    console.error("Organizer account deletion failed", error);
    return res.status(500).json({ success: false, message: "Unable to delete organizer account" });
  }
}
