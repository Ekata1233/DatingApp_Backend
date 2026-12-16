import { Router } from "express";

import {
  createSupportContactController,
  updateSupportContactController,
  getAllSupportContactsController,
} from "./supportContact.controller";

const router = Router();

// ==========================================
// CREATE SUPPORT CONTACT
// ==========================================

router.post(
  "/create",
  createSupportContactController,
);

// ==========================================
// UPDATE SUPPORT CONTACT
// ==========================================

router.patch(
  "/:id/update",
  updateSupportContactController,
);

// ==========================================
// GET ALL SUPPORT CONTACTS
// ==========================================

router.get(
  "/get-all",
  getAllSupportContactsController,
);

export default router;