import type { NextFunction, Response } from "express";
import { ZodError } from "zod";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import {
  createHostReviewService,
  getHostReviewsService,
  getMyHostReviewsService,
} from "./host-review.service";
import { HostReviewError } from "./host-review.types";
import {
  createHostReviewSchema,
  hostReviewQuerySchema,
  reviewIdSchema,
  reviewQuerySchema,
} from "./host-review.validation";

type ReviewRequest = PartnerRequest & { user?: { id: string } };

const handleReviewError = (error: unknown, res: Response, next: NextFunction) => {
  if (error instanceof ZodError) {
    return res.status(400).json({ success: false, message: "Invalid review request", errors: error.issues });
  }
  if (error instanceof HostReviewError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  if (error && typeof error === "object" && "code" in error && error.code === "P2010" &&
      "meta" in error && (error.meta as { code?: string })?.code === "42P01") {
    return res.status(503).json({ success: false, message: "Host review storage is unavailable" });
  }
  return next(error);
};

const getUserId = (req: ReviewRequest) => {
  if (!req.user?.id) throw new HostReviewError(401, "Authentication required");
  return req.user.id;
};

export const createHostReviewController = async (req: ReviewRequest, res: Response, next: NextFunction) => {
  try {
    const data = await createHostReviewService(
      getUserId(req),
      reviewIdSchema.parse(req.params.bookingId),
      createHostReviewSchema.parse(req.body),
    );
    return res.status(201).json({ success: true, message: "Host review submitted", data });
  } catch (error) {
    return handleReviewError(error, res, next);
  }
};

export const getMyHostReviewsController = async (req: ReviewRequest, res: Response, next: NextFunction) => {
  try {
    const data = await getMyHostReviewsService(getUserId(req), reviewQuerySchema.parse(req.query));
    return res.json({ success: true, data });
  } catch (error) {
    return handleReviewError(error, res, next);
  }
};

export const getHostReviewsController = async (req: ReviewRequest, res: Response, next: NextFunction) => {
  try {
    const hostId = req.partner?.hostId ?? req.params.hostId;
    if (!hostId) throw new HostReviewError(403, "Host access required");
    const query = hostReviewQuerySchema.parse(req.query);
    const data = await getHostReviewsService(reviewIdSchema.parse(hostId), query);
    return res.json({ success: true, data });
  } catch (error) {
    return handleReviewError(error, res, next);
  }
};
