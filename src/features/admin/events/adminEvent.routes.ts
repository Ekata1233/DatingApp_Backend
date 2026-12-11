import { Router } from "express";

import {
  getAllAdminEventsController,
  reviewAdminEventController,
  setAdminEventTrendingController,
} from "./adminEvent.controller";

const router = Router();

// GET ALL EVENTS - ALL STATUSES
router.get(
  "/events/get-all-list",
  getAllAdminEventsController
);
// UNDER REVIEW / APPROVE / REJECT EVENT
router.patch(
  "/events/:eventId/review",
  reviewAdminEventController
);

router.patch("/events/:eventId/trending", setAdminEventTrendingController);

export default router;
