import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import {
  addEventCancellationPolicySchema,
  getEventCancellationPoliciesSchema,
} from "./eventCancellationPolicy.validation";
import {
  addEventCancellationPolicyService,
  getEventCancellationPoliciesService,
} from "./eventCancellationPolicy.service";

const handleError = (res: Response, error: unknown) => {
  if (error instanceof ZodError) {
    return res.status(400).json({ success: false, message: error.issues[0].message });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return res.status(409).json({ success: false, message: "A policy with this title already exists." });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
    return res.status(404).json({ success: false, message: "Cancellation policy not found." });
  }
  console.error("Event cancellation policy request failed", error);
  return res.status(500).json({ success: false, message: "Event cancellation policy request failed." });
};

export const addEventCancellationPolicyController = async (req: Request, res: Response) => {
  try {
    const payload = addEventCancellationPolicySchema.parse(req.body);
    const data = await addEventCancellationPolicyService(payload);
    return res.status(200).json({
      success: true,
      message: Array.isArray(payload)
        ? "Event cancellation policies saved successfully."
        : "Event cancellation policy saved successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getEventCancellationPoliciesController = async (req: Request, res: Response) => {
  try {
    const { title } = getEventCancellationPoliciesSchema.parse(req.query);
    const data = await getEventCancellationPoliciesService(title);
    return res.status(200).json({
      success: true,
      message: "Event cancellation policies fetched successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
};
