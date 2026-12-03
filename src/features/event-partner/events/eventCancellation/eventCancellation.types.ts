import { EventCancellationPolicy, EventRefundMethod, Prisma } from "@prisma/client";

// ======================================================
// CANCELLATION PREVIEW INPUT
// ======================================================

export interface CancellationPreviewInput {
  userId: string;
  bookingId: string;
}

// ======================================================
// CANCEL EVENT BOOKING INPUT
// ======================================================

export interface CancelEventBookingInput {
  userId: string;
  bookingId: string;
  reason?: string;
  refundMethod?: EventRefundMethod;
  expectedRefundAmount: number;
}

// ======================================================
// REFUND CALCULATION INPUT
// ======================================================

export interface RefundCalculationInput {
  eventStartDateTime: Date;
  paidAmount: Prisma.Decimal | number;
  platformFee: Prisma.Decimal | number;
  gstAmount: Prisma.Decimal | number;
  cancellationPolicy: EventCancellationPolicy;
  now?: Date;
}

// ======================================================
// REFUND CALCULATION RESULT
// ======================================================
export interface CancellationPolicyItem {
  label: string;

  minimumDays: number;

  maximumDays: number | null;

  refundPercentage: number;

  isApplicable: boolean;
}

export interface RefundCalculationResult {
  remainingDays: number;

  refundPercentage: number;

  cancellationPercentage: number;

  ticketAmount: number;

  platformFee: number;

  gstAmount: number;

  convenienceFee: number;

  nonRefundableAmount: number;

  paidAmount: number;

  refundAmount: number;

  cancellationCharge: number;

  totalDeduction: number;

  isRefundEligible: boolean;

  policyLabel: string;

  refundDescription: string;

  cancellationPolicy: CancellationPolicyItem[];
}

// ======================================================
// REFUND STATUS INPUT
// ======================================================

export interface RefundStatusInput {
  userId: string;
  bookingId: string;
}

// ======================================================
// EVENT CANCELLATION POLICIES
// ======================================================

interface CancellationPolicyRule {
  label: string;
  minimumDays: number;
  maximumDays: number | null;
  refundPercentage: number;
}

export const EVENT_CANCELLATION_POLICIES: Partial<
  Record<EventCancellationPolicy, CancellationPolicyRule[]>
> = {
  // ============================================
  // STANDARD EVENT
  // ============================================

  STANDARD: [
    {
      label: "7+ days",
      minimumDays: 7,
      maximumDays: null,
      refundPercentage: 90,
    },
    {
      label: "3–7 days",
      minimumDays: 3,
      maximumDays: 7,
      refundPercentage: 50,
    },
    {
      label: "Less than 3 days",
      minimumDays: 0,
      maximumDays: 3,
      refundPercentage: 0,
    },
  ],

  // ============================================
  // TRIPS AND CAMPING
  // ============================================

  TRIPS_AND_CAMPING: [
    {
      label: "15+ days",
      minimumDays: 15,
      maximumDays: null,
      refundPercentage: 90,
    },
    {
      label: "7–15 days",
      minimumDays: 7,
      maximumDays: 15,
      refundPercentage: 50,
    },
    {
      label: "Less than 7 days",
      minimumDays: 0,
      maximumDays: 7,
      refundPercentage: 0,
    },
  ],
};