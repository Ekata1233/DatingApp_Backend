import type { Request, Response } from "express";
import { setOrganizerFollow } from "./organizer-follow.service";
import { organizerFollowParamsSchema } from "./organizer-follow.validation";

type UserRequest = Request & { user?: { id: string } };

function updateOrganizerFollow(isFollowing: boolean) {
  return async (req: UserRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });

    const params = organizerFollowParamsSchema.safeParse(req.params);
    if (!params.success) return res.status(400).json({ success: false, message: "Invalid business ID" });

    try {
      const data = await setOrganizerFollow(userId, params.data.businessId, isFollowing);
      if (!data) return res.status(404).json({ success: false, message: "Organizer not found" });
      return res.json({ success: true, data });
    } catch (error) {
      console.error("Update organizer follow error", error);
      return res.status(500).json({ success: false, message: "Failed to update organizer follow" });
    }
  };
}

export const followOrganizerController = updateOrganizerFollow(true);
export const unfollowOrganizerController = updateOrganizerFollow(false);
