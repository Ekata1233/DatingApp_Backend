export interface HostSummaryQuery {
  eventDateId?: string;
}

export interface HostSummaryAuth {
  id: string;
  businessId: string;
}

export interface HostSummaryProfile {
  id: string;
  fullName: string;
  firstName: string;
  initials: string;
  photoUrl: string | null;
  greeting: string;
  role: string;
  roleLabel: string;
}

export interface HostSummaryBusiness {
  id: string;
  name: string;
  logoUrl: string | null;
  assignedEventsCount: number;
  description: string;
}

export interface HostBoardingSummary {
  totalGuests: number;
  boardedGuests: number;
  women: number;
  men: number;
  others: number;
  missing: number;
  progressPercentage: number;
}

export interface HostSummaryEvent {
  eventId: string;
  eventDateId: string;

  title: string | null;
  eventDurationType: string | null;
  tripType: string | null;

  startDateTime: Date;
  endDateTime: Date | null;

  timezone: string;

  isToday: boolean;
  currentDay: number;
  totalDays: number;

  hostRole: "PRIMARY_HOST" | "CO_HOST";

  boardingTime: string | null;
  boardingDateTime: Date | null;

  location: {
    pickupCity: string | null;
    pickupPoint: string | null;
    exactPickupSpot: string | null;
    displayAddress: string | null;
    latitude: number | null;
    longitude: number | null;
    googleMapsLink: string | null;
  };

  statusLabel: string;

  boarding: HostBoardingSummary | null;
}

export interface HostSummaryResponse {
  host: HostSummaryProfile;

  business: HostSummaryBusiness;

  todayEvent: HostSummaryEvent | null;

  stats: {
    eventsHosted: number;
    guestsCheckedIn: number | null;
    completedEventDates: number;
    upcomingEventDates: number;
    totalGuestsBooked: number | null;
    checkInRate: number | null;
    eventsHostedThisMonth: number;
    lastHostedEvent: Pick<
      HostSummaryEvent,
      "eventId" | "eventDateId" | "title" | "startDateTime" | "timezone"
    > | null;
  };

  permissions: {
    canViewGuestList: boolean;
    canCheckInGuests: boolean;
    canUpdateRunSheetProgress: boolean;
    canViewRoomList: boolean;
    canReportIncidentSOS: boolean;
    canMessageGuests: boolean;
  };
}
