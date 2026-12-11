import {
  Prisma,
  EventBookingStatus,
  EventBookingPaymentStatus,
  EventBookingRefundStatus,
  EventDateStatus,
  EventTicketStatus,
} from "@prisma/client";

import {
  EVENT_CANCELLATION_POLICIES,
  type RefundCalculationInput,
  type RefundCalculationResult,
} from "./eventCancellation.types";

// ======================================================
// CUSTOM ERROR
// ======================================================

export class EventCancellationError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);

    this.name = "EventCancellationError";
  }
}

// ======================================================
// CANCELLATION POLICY
// ======================================================

export const EVENT_CANCELLATION_POLICY = [
  {
    label: "7+ days",
    minimumDays: 7,
    refundPercentage: 90,
  },
  {
    label: "3–7 days",
    minimumDays: 3,
    refundPercentage: 50,
  },
  {
    label: "Less than 3 days",
    minimumDays: 0,
    refundPercentage: 0,
  },
];

// ======================================================
// ROUND MONEY
// ======================================================

export const roundMoney = (
  amount: Prisma.Decimal | number,
): number => {
  return new Prisma.Decimal(amount)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    .toNumber();
};

// ======================================================
// CALCULATE REFUND
// ======================================================

// ======================================================
// CALCULATE EVENT REFUND
// ======================================================

export const calculateEventRefund = ({
  eventStartDateTime,
  paidAmount,
  platformFee,
  gstAmount,
  cancellationPolicy,
  now = new Date(),
}: RefundCalculationInput): RefundCalculationResult => {
  // ============================================
  // STEP 1 - CALCULATE REMAINING DAYS
  // ============================================

  const remainingMilliseconds =
    eventStartDateTime.getTime() - now.getTime();

  if (remainingMilliseconds <= 0) {
    throw new EventCancellationError(
      400,
      "Cancellation is not allowed after the event starts",
    );
  }

  const remainingDays =
    remainingMilliseconds / (1000 * 60 * 60 * 24);

  // ============================================
  // STEP 2 - GET CANCELLATION POLICY
  // ============================================

  const policyRules =
    EVENT_CANCELLATION_POLICIES[cancellationPolicy];

  if (!policyRules) {
    throw new EventCancellationError(
      409,
      "Cancellation policy is not configured",
    );
  }

  const applicablePolicy = policyRules.find(
    (policy) =>
      remainingDays >= policy.minimumDays &&
      (
        policy.maximumDays === null ||
        remainingDays < policy.maximumDays
      ),
  );

  if (!applicablePolicy) {
    throw new EventCancellationError(
      400,
      "Unable to determine cancellation policy",
    );
  }

  const refundPercentage =
    applicablePolicy.refundPercentage;

  const cancellationPercentage =
    100 - refundPercentage;

  // ============================================
  // STEP 3 - CONVERT TO DECIMAL
  // ============================================

  const paidAmountDecimal =
    new Prisma.Decimal(paidAmount);

  const platformFeeDecimal =
    new Prisma.Decimal(platformFee);

  const gstAmountDecimal =
    new Prisma.Decimal(gstAmount);

  // ============================================
  // STEP 4 - NON-REFUNDABLE CONVENIENCE FEE
  // ============================================

  const convenienceFee =
    platformFeeDecimal.plus(gstAmountDecimal);

  if (
    paidAmountDecimal.lt(0) ||
    platformFeeDecimal.lt(0) ||
    gstAmountDecimal.lt(0) ||
    convenienceFee.gt(paidAmountDecimal)
  ) {
    throw new EventCancellationError(
      409,
      "Invalid booking pricing details",
    );
  }

  // ============================================
  // STEP 5 - NET TICKET AMOUNT
  // ============================================

  const ticketAmount =
    paidAmountDecimal.minus(convenienceFee);

  // ============================================
  // STEP 6 - CALCULATE REFUND AMOUNT
  // ============================================

  const refundAmount = ticketAmount
    .mul(refundPercentage)
    .div(100)
    .toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP,
    );

  // ============================================
  // STEP 7 - CALCULATE CANCELLATION CHARGE
  // ============================================

  const cancellationCharge =
    ticketAmount.minus(refundAmount);

  // ============================================
  // STEP 8 - TOTAL DEDUCTION
  // ============================================

  const totalDeduction =
    cancellationCharge.plus(convenienceFee);

  // ============================================
  // STEP 9 - POLICY FOR FRONTEND
  // ============================================

  const policies = policyRules.map((policy) => ({
    ...policy,

    isApplicable:
      policy.minimumDays ===
      applicablePolicy.minimumDays,
  }));

  // ============================================
  // STEP 10 - RETURN REFUND DETAILS
  // ============================================

  return {
    remainingDays: Math.floor(remainingDays),

    refundPercentage,

    cancellationPercentage,

    ticketAmount: roundMoney(ticketAmount),

    platformFee: roundMoney(platformFeeDecimal),

    gstAmount: roundMoney(gstAmountDecimal),

    convenienceFee: roundMoney(convenienceFee),

    nonRefundableAmount:
      roundMoney(convenienceFee),

    paidAmount: roundMoney(paidAmountDecimal),

    refundAmount: roundMoney(refundAmount),

    cancellationCharge:
      roundMoney(cancellationCharge),

    totalDeduction: roundMoney(totalDeduction),

    isRefundEligible: refundAmount.gt(0),

    policyLabel: applicablePolicy.label,

    refundDescription:
      `Cancelling ${applicablePolicy.label} before the event · ` +
      `${refundPercentage}% of the ticket price is refunded`,

    cancellationPolicy: policies,
  };
};

// ======================================================
// BOOKING VALIDATION
// ======================================================

interface CancellationBookingValidation {
  status: EventBookingStatus;

  paymentStatus: EventBookingPaymentStatus;

  refundStatus: EventBookingRefundStatus;

  paidAmount: Prisma.Decimal;

  cancelledAt: Date | null;

  eventDate: {
    status: EventDateStatus;
    startDateTime: Date;
  };

  tickets: {
    status: EventTicketStatus;
    checkedInAt: Date | null;
  }[];
}

export const validateBookingCancellation = (
  booking: CancellationBookingValidation,
  now = new Date(),
) => {
  // ================================================
  // ALREADY CANCELLED
  // ================================================

  if (
    booking.cancelledAt ||
    booking.status === EventBookingStatus.CANCELLED ||
    booking.status === EventBookingStatus.REFUNDED ||
    booking.status ===
      EventBookingStatus.REFUND_PENDING
  ) {
    throw new EventCancellationError(
      409,
      "This booking has already been cancelled",
    );
  }

  // ================================================
  // CONFIRMED BOOKINGS ONLY
  // ================================================

  if (
    booking.status !== EventBookingStatus.CONFIRMED
  ) {
    throw new EventCancellationError(
      400,
      "Only confirmed bookings can be cancelled",
    );
  }

  // ================================================
  // PAYMENT VALIDATION
  // ================================================

  if (
    booking.paymentStatus !==
    EventBookingPaymentStatus.PAID
  ) {
    throw new EventCancellationError(
      400,
      "Booking payment is not completed",
    );
  }

  if (booking.paidAmount.lt(0)) {
    throw new EventCancellationError(
      400,
      "Invalid booking payment amount",
    );
  }

  // ================================================
  // EXISTING REFUND VALIDATION
  // ================================================

  if (
    booking.refundStatus !==
    EventBookingRefundStatus.NOT_REQUESTED
  ) {
    throw new EventCancellationError(
      409,
      "A refund already exists for this booking",
    );
  }

  // ================================================
  // EVENT DATE VALIDATION
  // ================================================

  if (
    booking.eventDate.status !==
    EventDateStatus.SCHEDULED
  ) {
    throw new EventCancellationError(
      400,
      "This event date is not eligible for user cancellation",
    );
  }

  if (
    booking.eventDate.startDateTime.getTime() <=
    now.getTime()
  ) {
    throw new EventCancellationError(
      400,
      "The event has already started",
    );
  }

  // ================================================
  // CHECK-IN VALIDATION
  // ================================================

  const hasUsedTicket = booking.tickets.some(
    (ticket) =>
      ticket.checkedInAt !== null ||
      ticket.status === EventTicketStatus.CHECKED_IN ||
      ticket.status === EventTicketStatus.CHECKED_OUT ||
      ticket.status === EventTicketStatus.ATTENDED,
  );

  if (hasUsedTicket) {
    throw new EventCancellationError(
      400,
      "Cancellation is not allowed after check-in",
    );
  }

  // ================================================
  // TICKET VALIDATION
  // ================================================

  if (
    booking.tickets.length === 0 ||
    booking.tickets.some(
      (ticket) =>
        ticket.status !== EventTicketStatus.CONFIRMED,
    )
  ) {
    throw new EventCancellationError(
      409,
      "Booking tickets are not eligible for full cancellation",
    );
  }
};

// ======================================================
// SERIALIZABLE TRANSACTION RETRY
// ======================================================

export const withTransactionRetry = async <T>(
  operation: () => Promise<T>,
  maxAttempts = 3,
): Promise<T> => {
  for (
    let attempt = 1;
    attempt <= maxAttempts;
    attempt++
  ) {
    try {
      return await operation();
    } catch (error) {
      const isRetryable =
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        (
          error.code === "P2034" ||
          error.code === "P2002"
        );

      if (!isRetryable) {
        throw error;
      }

      if (attempt === maxAttempts) {
        throw new EventCancellationError(
          409,
          "Booking is being updated. Please try again",
        );
      }

      await new Promise((resolve) =>
        setTimeout(resolve, attempt * 100),
      );
    }
  }

  throw new EventCancellationError(
    500,
    "Transaction could not be completed",
  );
};