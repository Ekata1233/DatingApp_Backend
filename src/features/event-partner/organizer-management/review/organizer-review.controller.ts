import type { Response } from "express";
import { z } from "zod";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { getOrganizerReviews, replyToOrganizerReview } from "./organizer-review.service";

const reviewQuery = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const reviewParams = z.object({ reviewId: z.uuid() });
const replyBody = z.object({ reply: z.string().trim().min(1).max(2000) }).strict();

export async function getOrganizerReviewsController(req: PartnerRequest, res: Response) {
  const businessId = req.partner?.businessId;
  if (!businessId) {
    return res.status(403).json({ success: false, message: "Organizer business is required" });
  }

  const query = reviewQuery.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({ success: false, message: "Invalid query parameters", errors: query.error.issues });
  }

  try {
    const data = await getOrganizerReviews(businessId, query.data);
    return res.json({ success: true, message: "Organizer reviews fetched successfully", data });
  } catch (error) {
    console.error("Failed to fetch organizer reviews:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch organizer reviews" });
  }
}

export async function replyToOrganizerReviewController(req: PartnerRequest, res: Response) {
  const businessId = req.partner?.businessId;
  if (!businessId) {
    return res.status(403).json({ success: false, message: "Organizer business is required" });
  }

  const params = reviewParams.safeParse(req.params);
  if (!params.success) {
    return res.status(400).json({ success: false, message: "Invalid review ID" });
  }

  const body = replyBody.safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({ success: false, message: "Invalid reply", errors: body.error.issues });
  }

  try {
    const result = await replyToOrganizerReview(businessId, params.data.reviewId, body.data.reply);
    if (result.status === "NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Review not found" });
    }
    if (result.status === "ALREADY_REPLIED") {
      return res.status(409).json({ success: false, message: "This review already has a reply" });
    }
    return res.status(result.created ? 201 : 200).json({
      success: true, message: "Organizer reply saved successfully", data: result.review,
    });
  } catch (error) {
    console.error("Failed to save organizer reply:", error);
    return res.status(500).json({ success: false, message: "Failed to save organizer reply" });
  }
}
