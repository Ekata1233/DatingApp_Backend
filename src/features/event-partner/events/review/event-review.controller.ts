import type { Response } from "express";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { getEventReviews } from "./event-review.service";
import { eventReviewParamsSchema, eventReviewQuerySchema } from "./event-review.validation";

export const getEventReviewsController = async (req: PartnerRequest, res: Response) => {
  const businessId = req.partner?.businessId;
  if (!businessId) {
    return res.status(403).json({ success: false, message: "Organizer business is required" });
  }

  const params = eventReviewParamsSchema.safeParse(req.params);
  if (!params.success) {
    return res.status(400).json({ success: false, message: "Invalid event ID" });
  }

  const query = eventReviewQuerySchema.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters",
      errors: query.error.issues,
    });
  }

  try {
    const data = await getEventReviews({ ...params.data, ...query.data, businessId });
    if (!data) {
      return res.status(404).json({ success: false, message: "Event not found" });
    }

    return res.status(200).json({ success: true, message: "Event reviews fetched successfully", data });
  } catch (error) {
    console.error("Failed to fetch event reviews:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch event reviews" });
  }
};
