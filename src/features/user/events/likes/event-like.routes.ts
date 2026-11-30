import { Router } from "express";
import authMiddleware from "../../../../middleware/auth.middleware";
import { getLikedEventsController, likeEventController, unlikeEventController } from "./event-like.controller";

const router = Router();

router.get("/events/likes", authMiddleware, getLikedEventsController);
router.post("/events/:eventId/like", authMiddleware, likeEventController);
router.delete("/events/:eventId/like", authMiddleware, unlikeEventController);

export default router;
