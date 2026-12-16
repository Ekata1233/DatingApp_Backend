import { z } from "zod";

import {
  getCommitmentsQuerySchema,
} from "./commitment.validation";

export type GetCommitmentsQuery = z.infer<
  typeof getCommitmentsQuerySchema
>;

export type PairVerificationStatus =
  | "BOTH_VERIFIED"
  | "ONE_VERIFIED"
  | "NONE_VERIFIED";

export interface CommitmentSummary {
  totalPairs: number;
  activePairs: number;
  endedPairs: number;
  recentlyEndedPairs: number;
}

export class CommitmentError extends Error {
  constructor(
    message: string,
    public statusCode: number = 400,
  ) {
    super(message);
    this.name = "CommitmentError";
  }
}
export interface CommitmentDashboardStats {
  activeExclusivePairs: number;
  pendingRequests: number;
  averageExclusivityDays: number;
  endedThisWeek: number;
  startedThisWeek: number;
  endedLastWeek: number;
  endedChangePercentage: number | null;
}

export interface CommitmentIntentItem {
  label: string;
  count: number;
  percentage: number;
}