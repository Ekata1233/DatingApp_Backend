export const payoutStatuses = ["scheduled", "settling", "upcoming", "paid", "cancelled"] as const;

export type PayoutStatus = (typeof payoutStatuses)[number];

export interface OrganizerPayoutQuery {
  status: PayoutStatus | "all";
  page: number;
  limit: number;
}

export interface OrganizerPayoutDetailsParams {
  eventDateId: string;
}

export interface PayoutTimelineStep {
  key: "ticket_sales" | "event_day" | "complaint_window" | "bank_payout";
  label: string;
  at: Date | null;
  status: "done" | "current" | "next" | "unavailable";
}
