export const myTicketTabs = ["upcoming", "past", "waitlist", "cancelled"] as const;
export type MyTicketTab = (typeof myTicketTabs)[number];

export interface MyTicketsQuery {
  tab: MyTicketTab;
  category: string;
  page: number;
  limit: number;
}
