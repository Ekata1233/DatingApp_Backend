import type { NextFunction, Response } from "express";
import type { PartnerRequest } from "../../../types/partnerAuth.types";
import {
  guestMessageQuerySchema,
  sendGuestMessageSchema,
} from "./guest-messages.validation";
import {
  getGuestMessagesService,
  sendGuestMessageService,
} from "./guest-messages.service";
import { GuestMessageServiceError } from "./guest-messages.types";

const parseGuestMessageQuery = (req: PartnerRequest) => {
  const result = guestMessageQuerySchema.safeParse({
    eventId: req.params.eventId,
    eventDateId: req.query.eventDateId,
  });

  if (!result.success) {
    throw new GuestMessageServiceError("Invalid event or date ID");
  }

  return result.data;
};

const handleGuestMessageError = (error: unknown, res: Response, next: NextFunction) => {
  if (error instanceof GuestMessageServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  return next(error);
};

export const getGuestMessagesController = async (
  req: PartnerRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const query = parseGuestMessageQuery(req);
    const data = await getGuestMessagesService(req.partner, query);

    res.set("Cache-Control", "no-store");
    return res.json({ success: true, data });
  } catch (error) {
    return handleGuestMessageError(error, res, next);
  }
};

export const sendGuestMessageController = async (
  req: PartnerRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const query = parseGuestMessageQuery(req);
    const input = sendGuestMessageSchema.safeParse(req.body);

    if (!input.success) {
      throw new GuestMessageServiceError("Choose a template or enter a message (1–500 characters)");
    }

    const { summary, ...data } = await sendGuestMessageService(req.partner, query, input.data);

    res.set("Cache-Control", "no-store");
    return res.json({ success: data.failed === 0, message: summary, data });
  } catch (error) {
    return handleGuestMessageError(error, res, next);
  }
};
