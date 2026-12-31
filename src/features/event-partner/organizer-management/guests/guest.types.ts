export type GuestListType =
  | "all"
  | "checked_in"
  | "not_arrived"
  | "cancelled";

export type GuestAttendanceStatus =
  | "CHECKED_IN"
  | "NOT_ARRIVED"
  | "CANCELLED"
  | "NO_SHOW";

  export type GuestPartnerRole = "ORGANIZER" | "HOST";

export interface GetGuestListParams {
  partnerId: string;
  businessId: string;
  role: GuestPartnerRole;
  eventId: string;
  eventDateId: string;
  type: GuestListType;
  search?: string;
  page: number;
  limit: number;
}

export interface GuestListCounts {
  all: number;
  bookedTickets: number;
  booked: number;
  checkedIn: number;
  notArrived: number;
  cancelled: number;
  noShow: number;
}

export interface GuestListItem {
  ticketGuests: import("../../../event/bookingGuest").TicketGuestSummary[];
  id: string;
  userId: string | null;
  bookingId: string;
  bookingNumber: string;
  cancellationReason: string | null;
  bookingTicketId: string | null;
  ticketId: string | null;
  ticketType: string | null;

  fullName: string;
  age: number | null;
  gender: string | null;
  initials: string;

  bookedAt: Date;
  bookedLabel: string;

  status: GuestAttendanceStatus;

  isPrimaryGuest: boolean;
  isCheckedIn: boolean;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;

  canCheckIn: boolean;
  isFirstWelvorsEvent: boolean | null;
attendanceLabel: string;
}

export interface GuestPermissions {
  canViewGuestList: boolean;
  canCheckInGuests: boolean;
}

export interface GuestGenderCounts {
  women: number;
  men: number;
  other: number;
  unknown: number;
}
