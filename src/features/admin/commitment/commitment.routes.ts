import { Router } from "express";

import {
  getAllCommitmentsController,
  getCommitmentDetailsController,
  getCommitmentRequestDetailsController,
} from "./commitment.controller";

const router = Router();

// ======================================================
// GET ALL COMMITMENTS
// ======================================================

router.get(
  "/commitment/get-all",
  getAllCommitmentsController,
);

// ======================================================
// GET COMMITMENT DETAILS
// ======================================================

router.get(
  "/commitment/:relationshipId/get",
  getCommitmentDetailsController,
);
// REQUEST DETAILS

router.get(
  "/commitment/requests/:proposalId/get",
  getCommitmentRequestDetailsController,
);
export default router;