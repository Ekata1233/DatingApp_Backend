import type { getSingleUser } from "./users.service";

// Keep existing interface for compatibility
export interface User {
  name: string;
}

// ==========================================
// USER OVERVIEW PARAMS
// ==========================================

export interface UserOverviewParams {
  userId: string;
}

// ==========================================
// USER OVERVIEW ANSWER
// ==========================================

export interface UserOverviewAnswer {
  id: string;
  questionId: string;
  questionKey: string;
  questionTitle: string;
  optionId: string;
  optionValue: string;
  optionLabel: string;
  description: string | null;
}

// ==========================================
// USER OVERVIEW RESPONSE
// ==========================================

export type UserOverviewData = Awaited<
  ReturnType<typeof getSingleUser>
>;

export interface UserOverviewResponse {
  success: true;
  message: string;
  data: UserOverviewData;
}

// ==========================================
// USER DETAILS TAB TYPES
// ==========================================

export type UserDetailsType =
  | "overview"
  | "verification";

// ==========================================
// SUPPORTED VERIFICATION TYPES
// ==========================================

export type SupportedVerificationType =
  | "GOVERNMENT_ID"
  | "FACE_VERIFICATION"
  | "VIDEO_VERIFICATION";

export type VerificationFlowType =
  | "PHONE_VERIFICATION"
  | SupportedVerificationType;

export type VerificationDisplayStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "VERIFIED"
  | "REJECTED"
  | "EXPIRED"
  | "LOCKED";

export interface VerificationFlowItem {
  type: VerificationFlowType;
  title: string;
  description: string;
  status: VerificationDisplayStatus;
  points: number;
  maxPoints: number;
  verifiedAt: Date | null;
  expiresAt: Date | null;
}


export type AdminUserMatchesSubType =
  | "matches"
  | "likes"
  | "roses"
  | "superlikes"
  | "compliments"
  | "incoming"
  | "expired"
  | "unmatched";

export interface AdminUserMatchesQuery {
  subType: AdminUserMatchesSubType;
  page: number;
  limit: number;
  search?: string;
}

export type AdminMatchInteractionType =
  | "MATCH"
  | "LIKE"
  | "SUPERLIKE"
  | "ROSE"
  | "COMPLIMENT"
  | "GIFT"
  | "UNMATCHED";

export interface AdminMatchCounts {
  matchesCount: number;
  likesCount: number;
  rosesCount: number;
  superlikesCount: number;
  complimentsCount: number;
  incomingCount: number;
  expiredCount: number;
  unmatchedCount: number;
}

export interface AdminMatchMember {
  id: string;
  fullName: string | null;
  age: number | null;
  gender: string | null;
  profilePhoto: string | null;
  city: string | null;
  package: string;
  accountStatus: string;
}

export interface AdminMatchItem {
  id: string;
  memberId: string;

  type: AdminMatchInteractionType;

  direction:
    | "SENT"
    | "RECEIVED"
    | "MUTUAL";

  status: string;

  createdAt: Date;
  matchedAt?: Date | null;
  lastMessageAt?: Date | null;
  expiresAt?: Date | null;

  matchSource?: string;

  isMatched?: boolean;
  isMutual?: boolean;

  requiredMessages?: number;
  messagesSent?: number;
  isUnlocked?: boolean;
  unlockedAt?: Date | null;

  targetType?: string | null;
  targetId?: string | null;

  unmatchedAt?: Date | null;
  unmatchedBy?: string | null;
  unmatchReason?: string | null;
  unmatchNote?: string | null;
}

export interface AdminMatchPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export type AdminUserWalletSubType =
  | "coins"
  | "roses"
  | "compliments"
  | "boosts"
  | "date_plans";

export interface AdminUserWalletQuery {
  type: "wallet";
  subType: AdminUserWalletSubType;
  page: number;
  limit: number;
  transactionType?: string;
  status?: "PENDING" | "SUCCESS" | "FAILED";
  startDate?: string;
  endDate?: string;
}

export interface AdminUserWalletBalances {
  coins: {
    balance: number;
  };

  roses: {
    balance: number;
  };

  compliments: {
    balance: number;
  };

  boosts: {
    total: number;
    remaining: number;
  };

  datePlans: {
    balance: number;
    hosted: number;
    joined: number;
  };
}

export interface AdminWalletPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export type AdminMembershipTier =
  | "FREE"
  | "PREMIUM"
  | "VIP"
  | "VIP_ELITE";

export interface GetAdminUserPackageInput {
  userId: string;
  page: number;
  limit: number;
}

export interface AdminPackageCreditItem {
  transactionId: string;
  featureCode: string;
  title: string;
  quantity: number;
  balanceAfter: number;
  creditedAt: Date;
  transactionType: string;
}

export interface AdminPackagePriceItem {
  id: string;
  billingCycle: string;
  months: number | null;
  price: number;
  originalPrice: number | null;
  discountPercent: number | null;
  isHighlighted: boolean;
}

export interface AdminMembershipTierItem {
  id: string | null;
  name: AdminMembershipTier;
  displayName: string;
  slug: string;
  badgeLabel: string | null;
  tagline: string | null;
  description: string | null;
  isCurrent: boolean;
  prices: AdminPackagePriceItem[];
}

// ==========================================
// ADMIN USER GIFTS TYPES
// ==========================================

export type AdminUserGiftDirection =
  | "SENT"
  | "RECEIVED";

export type AdminUserGiftStatus =
  | "UNLOCKED"
  | "LOCKED"
  | "EXPIRED";

export interface AdminUserGiftsQuery {
  type: "gifts";
  sentPage: number;
  receivedPage: number;
  limit: number;
}

// ==========================================
// GIFT MEMBER
// ==========================================

export interface AdminUserGiftMember {
  id: string;
  fullName: string | null;
}

// ==========================================
// GIFT ITEM
// ==========================================

export interface AdminUserGiftItem {
  id: string;

  giftId: number;
  giftName: string;
  giftImage: string;

  categoryId: number;
  categoryName: string;

  pricePaid: number;

  direction: AdminUserGiftDirection;

  member: AdminUserGiftMember;

  status: AdminUserGiftStatus;

  isUnlocked: boolean;

  requiredMessages: number;
  messagesSent: number;

  unlockedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;

  targetType: string | null;
  targetId: string | null;

  walletTransactionId: string | null;
}

// ==========================================
// GIFTS SUMMARY
// ==========================================

export interface AdminUserGiftsSummary {
  totalGifts: number;

  totalSent: number;
  totalReceived: number;

  totalCoinsSpent: number;
  totalReceivedGiftValue: number;
}

// ==========================================
// GIFTS PAGINATION
// ==========================================

export interface AdminUserGiftsPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

// ==========================================
// FINAL GIFTS RESPONSE
// ==========================================

export interface AdminUserGiftsResponse {
  id: string;
  fullName: string | null;

  type: "gifts";

  summary: AdminUserGiftsSummary;

  giftsSent: AdminUserGiftItem[];

  giftsReceived: AdminUserGiftItem[];

  pagination: {
    sent: AdminUserGiftsPagination;
    received: AdminUserGiftsPagination;
  };
}

import { z } from "zod";

import {
  adminUserEventsQuerySchema,
} from "./users.validation";

// ==========================================
// ADMIN USER EVENTS QUERY TYPE
// ==========================================

export type AdminUserEventsQuery = z.infer<
  typeof adminUserEventsQuerySchema
>;

// ==========================================
// ADMIN USER EVENTS SERVICE INPUT
// ==========================================

export interface GetAdminUserEventsInput {
  userId: string;

  page: AdminUserEventsQuery["page"];

  limit: AdminUserEventsQuery["limit"];

  status?: AdminUserEventsQuery["status"];

  eventDurationType?:
    AdminUserEventsQuery["eventDurationType"];
}