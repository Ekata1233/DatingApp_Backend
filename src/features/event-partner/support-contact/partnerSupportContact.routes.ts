import { Router } from "express";
import { createSupportContactController, getAllSupportContactsController, updateSupportContactController } from "./partnerSupportContact.controller";


const router = Router();

// ==========================================
// CREATE SUPPORT CONTACT
// ==========================================

router.post(
  "/settings/support-contact/create",
  createSupportContactController,
);

// ==========================================
// UPDATE SUPPORT CONTACT
// ==========================================

router.patch(
  "/settings/support-contact/:id/update",
  updateSupportContactController,
);

// ==========================================
// GET ALL SUPPORT CONTACTS
// ==========================================

router.get(
  "/settings/support-contact/get",
  getAllSupportContactsController,
);

export default router;