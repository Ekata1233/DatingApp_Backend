import type { BusinessStatus, EventDateStatus } from "@prisma/client";

export interface OrganizerProfileSummary {
  greeting: { text: string; firstName: string | null; timezone: string };
  organizer: {
    businessId: string;
    brandName: string | null;
    legalName: string | null;
    city: string | null;
    logoUrl: string | null;
    status: BusinessStatus;
    isVerified: boolean;
  };
  rating: { average: number | null; reviewCount: number };
  eventsDone: number;
  tier: {
    current: "STANDARD";
    commissionPercentage: number | null;
    next: {
      name: "FLAGSHIP";
      completedEvents: number;
      requiredEvents: number;
      minimumRating: number;
      commissionPercentage: number;
      featuredPlacement: boolean;
      eligible: boolean;
    };
  };
  todayEvent: {
    eventId: string;
    eventDateId: string;
    status: EventDateStatus;
    title: string | null;
    venueName: string | null;
    startDateTime: Date;
    endDateTime: Date | null;
    gateOpensAt: Date | null;
    timezone: string;
    checkIn: { checkedIn: number; totalGuests: number; enabled: boolean; opensAt: Date | null };
  } | null;
}
