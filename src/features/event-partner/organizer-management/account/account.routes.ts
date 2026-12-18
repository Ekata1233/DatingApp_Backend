import { Router } from "express";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { deleteOrganizerAccount } from "./account.controller";

const router = Router();

router.delete("/organizer-management/account/delete", partnerAuthMiddleware, deleteOrganizerAccount);

export default router;
