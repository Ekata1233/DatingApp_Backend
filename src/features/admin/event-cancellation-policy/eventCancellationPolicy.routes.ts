import { Router } from "express";
import {
  addEventCancellationPolicyController,
  getEventCancellationPoliciesController,
} from "./eventCancellationPolicy.controller";

const router = Router();

router.post("/add", addEventCancellationPolicyController);
router.get("/get-all", getEventCancellationPoliciesController);

export default router;
