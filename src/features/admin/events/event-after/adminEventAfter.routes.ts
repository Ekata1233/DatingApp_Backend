import { Router } from "express";

import {
  createAdminEventAfterController,
  getAdminEventAfterController,
  updateAdminEventAfterController,
  toggleAdminEventAfterController,
  deleteAdminEventAfterController,
} from "./adminEventAfter.controller";

const router = Router();

// ==========================================
// CREATE AFTER EVENT
// ==========================================

router.post(
  "/event-after/create",
  createAdminEventAfterController,
);

// ==========================================
// GET AFTER EVENT
// ==========================================

router.get(
  "/event-after/get",
  getAdminEventAfterController,
);

// ==========================================
// UPDATE AFTER EVENT
// ==========================================

router.patch(
  "/event-after/update",
  updateAdminEventAfterController,
);

// ==========================================
// TOGGLE AFTER EVENT
// ==========================================

router.patch(
  "/event-after/toggle",
  toggleAdminEventAfterController,
);

// ==========================================
// DELETE AFTER EVENT
// ==========================================

router.delete(
  "/event-after/delete",
  deleteAdminEventAfterController,
);

export default router;