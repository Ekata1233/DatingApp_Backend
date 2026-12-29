import {
  Request,
  Response,
  NextFunction,
} from "express";

import { z } from "zod";

import {
  getPublicOrganizerProfileService,
} from "./organizer-profile.service";

const organizerProfileParamsSchema = z.object({
  businessId: z.string().uuid(),
});

export const getPublicOrganizerProfileController =
  async (
    req: Request & { user?: { id: string } },
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const validation =
        organizerProfileParamsSchema.safeParse(
          req.params,
        );

      if (!validation.success) {
        return res.status(400).json({
          success: false,

          message: "Invalid business ID",

          errors: validation.error.issues.map(
            (issue) => ({
              field: issue.path.join("."),
              message: issue.message,
            }),
          ),
        });
      }

      const { businessId } = validation.data;

      const data =
        await getPublicOrganizerProfileService(
          businessId,
          req.user?.id,
        );

      res.set("Cache-Control", "private, no-store");
      return res.status(200).json({
        success: true,

        message:
          "Organizer profile fetched successfully",

        data,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        "statusCode" in error &&
        error.statusCode === 404
      ) {
        return res.status(404).json({
          success: false,
          message: error.message,
        });
      }

      next(error);
    }
  };
