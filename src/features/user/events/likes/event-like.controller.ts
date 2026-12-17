import type { Request, Response } from "express";
import { getLikedEvents, likeEvent, unlikeEvent } from "./event-like.service";
import { eventLikeParamsSchema, likedEventsQuerySchema } from "./event-like.validation";

type UserRequest = Request & { user?: { id: string } };

function updateEventLike(update: typeof likeEvent | typeof unlikeEvent) {
  return async (req: UserRequest, res: Response) => {
    const userId = req.user?.id;
    console.log("user I d : ", userId)
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });

    const params = eventLikeParamsSchema.safeParse(req.params);
    console.log("params : ", params)
    if (!params.success) return res.status(400).json({ success: false, message: "Invalid event ID" });

    try {
      const data = await update(userId, params.data.eventId);
      
      console.log("Event not found : ", data)
      if (!data) return res.status(404).json({ success: false, message: "Event not found" });
      return res.json({ success: true, data });
    } catch (error) {
      console.error("Update event like error:", error);
      return res.status(500).json({ success: false, message: "Failed to update event like" });
    }
  };
}

export const likeEventController = updateEventLike(likeEvent);
export const unlikeEventController = updateEventLike(unlikeEvent);

export async function getLikedEventsController(req: UserRequest, res: Response) {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });

  const query = likedEventsQuerySchema.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({ success: false, message: "Invalid pagination", errors: query.error.issues });
  }

  try {
    const data = await getLikedEvents(userId, query.data);
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Get liked events error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch liked events" });
  }
}
