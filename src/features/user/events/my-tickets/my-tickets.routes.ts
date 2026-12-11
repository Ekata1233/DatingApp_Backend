import { Router } from "express";
import authMiddleware from "../../../../middleware/auth.middleware";
import { getMyTicketsController } from "./my-tickets.controller";

const router = Router();

router.get("/events/my-tickets", authMiddleware, getMyTicketsController);

export default router;
