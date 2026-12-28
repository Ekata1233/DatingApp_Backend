import { createHash } from "node:crypto";
import {
  Prisma,
  EventBookingStatus,
  EventBookingRefundStatus,
  EventRefundMethod,
  EventTicketStatus,
  EventBookingActorType,
  EventTicketType,
  TransactionType,
  TransactionStatus,
  TransactionSource,
  EventCancellationPolicy,
  EventDurationType,
  EventPhotoType,
} from "@prisma/client";

// Update according to your existing Prisma import path

import type {
  CancellationPreviewInput,
  CancelEventBookingInput,
  RefundStatusInput,
} from "./eventCancellation.types";

import {
  calculateEventRefund,
  validateBookingCancellation,
  EVENT_CANCELLATION_POLICY,
  EventCancellationError,
  withTransactionRetry,
  roundMoney,
} from "./eventCancellation.helper";
import { prisma } from "../../../../prisma/prismaClient";

// ======================================================
// COMMON BOOKING SELECT
// ======================================================

const cancellationBookingSelect = {
  id: true,

  userId: true,

  eventId: true,

  eventDateId: true,

  bookingNumber: true,

  ticketCount: true,

  // ============================================
  // PRICING DETAILS
  // ============================================

  ticketAmount: true,

  platformFee: true,

  gstAmount: true,

  discountAmount: true,

  totalAmount: true,

  paidAmount: true,

  // ============================================
  // BOOKING STATUS
  // ============================================

  status: true,

  paymentStatus: true,

  refundStatus: true,

  cancelledAt: true,

  policySnapshot: true,

  // ============================================
  // EVENT DETAILS
  // ============================================

  event: {
    select: {
      id: true,

      title: true,

      eventDurationType: true,

      cancellationPolicy: true,

      cancellationDescription: true,

      waitlistEnabled: true,

      // ========================================
      // EVENT COVER IMAGE
      // ========================================

      photos: {
        where: {
          photoType: EventPhotoType.EVENT,
        },

        orderBy: {
          sortOrder: "asc",
        },

        take: 1,

        select: {
          photoUrl: true,
        },
      },

      // ========================================
      // SINGLE DAY EVENT VENUE
      // ========================================

      venue: {
        select: {
          venueName: true,

          fullAddress: true,

          exactMeetingPoint: true,
        },
      },

      // ========================================
      // MULTI DAY TRIP PICKUP
      // ========================================

      tripDetails: {
        select: {
          pickupCity: true,

          pickupPoint: true,

          exactPickupSpot: true,

          destinationPlace: true,
        },
      },
    },
  },

  // ============================================
  // EVENT DATE
  // ============================================

  eventDate: {
    select: {
      id: true,

      startDateTime: true,

      endDateTime: true,

      timezone: true,

      status: true,
    },
  },

  // ============================================
  // BOOKING TICKETS
  // ============================================

  tickets: {
    select: {
      id: true,

      ticketId: true,

      ticketType: true,

      guestCount: true,

      status: true,

      checkedInAt: true,
    },
  },
} satisfies Prisma.EventBookingSelect;

type CancellationBooking =
  Prisma.EventBookingGetPayload<{
    select: typeof cancellationBookingSelect;
  }>;

// ======================================================
// RESOLVE BOOKING CANCELLATION POLICY
// ======================================================

const resolveCancellationPolicy = (
  booking: CancellationBooking,
): EventCancellationPolicy => {
  const snapshot = booking.policySnapshot;

  // Prefer the policy accepted during booking.

  if (
    snapshot &&
    typeof snapshot === "object" &&
    !Array.isArray(snapshot)
  ) {
    const savedPolicy = snapshot.cancellationPolicy;

    if (
      typeof savedPolicy === "string" &&
      Object.values(EventCancellationPolicy).includes(
        savedPolicy as EventCancellationPolicy,
      )
    ) {
      return savedPolicy as EventCancellationPolicy;
    }
  }

  // Existing event cancellation policy

  if (booking.event.cancellationPolicy) {
    return booking.event.cancellationPolicy;
  }

  // Fallback for existing bookings

  return booking.event.eventDurationType ===
    EventDurationType.MULTI_DAY
    ? EventCancellationPolicy.TRIPS_AND_CAMPING
    : EventCancellationPolicy.STANDARD;
};

// ======================================================
// COMMON BOOKING REFUND CALCULATION
// ======================================================

const calculateBookingRefund = (
  booking: CancellationBooking,
  now: Date,
) => {
  return calculateEventRefund({
    eventStartDateTime:
      booking.eventDate.startDateTime,

    paidAmount: booking.paidAmount,

    platformFee: booking.platformFee,

    gstAmount: booking.gstAmount,

    cancellationPolicy:
      resolveCancellationPolicy(booking),

    now,
  });
};
// ======================================================
// GET EVENT CANCELLATION PREVIEW
// ======================================================

export const getCancellationPreviewService = async ({
  userId,
  bookingId,
}: CancellationPreviewInput) => {
  // ============================================
  // STEP 1 - GET BOOKING
  // ============================================

  const booking = await prisma.eventBooking.findFirst({
    where: {
      id: bookingId,

      userId,
    },

    select: cancellationBookingSelect,
  });

  if (!booking) {
    throw new EventCancellationError(
      404,
      "Event booking not found",
    );
  }

  // ============================================
  // STEP 2 - VALIDATE CANCELLATION
  // ============================================

  const now = new Date();

  validateBookingCancellation(booking, now);

  // ============================================
  // STEP 3 - CALCULATE REFUND
  // ============================================

  const refund = calculateBookingRefund(
    booking,
    now,
  );

  // ============================================
  // STEP 4 - EVENT LOCATION
  // ============================================

  const isMultiDay =
    booking.event.eventDurationType ===
    EventDurationType.MULTI_DAY;

  const location = isMultiDay
    ? {
        type: "PICKUP",

        label: "Pickup",

        name:
          booking.event.tripDetails?.pickupPoint ??
          booking.event.tripDetails?.pickupCity ??
          null,

        address:
          booking.event.tripDetails?.exactPickupSpot ??
          null,

        city:
          booking.event.tripDetails?.pickupCity ??
          null,
      }
    : {
        type: "VENUE",

        label: "Venue",

        name:
          booking.event.venue?.venueName ??
          null,

        address:
          booking.event.venue?.fullAddress ??
          booking.event.venue?.exactMeetingPoint ??
          null,

        city: null,
      };

  // ============================================
  // STEP 5 - REFUND METHODS
  // ============================================

  const refundMethods = refund.isRefundEligible
    ? [
        {
          value: EventRefundMethod.WALLET,

          title: "Welvors Wallet",

          description:
            "Instant refund to your Welvors wallet",

          processingType: "INSTANT",

          isRecommended: true,
        },
        {
          value: EventRefundMethod.BANK_TRANSFER,

          title: "Bank Transfer",

          description:
            "Refund processed after admin approval",

          processingType: "MANUAL",

          isRecommended: false,
        },
      ]
    : [];

  // ============================================
  // STEP 6 - REFUND BREAKDOWN
  // ============================================

  const refundBreakdown = [
    {
      key: "TICKET_AMOUNT",

      label:
        `Ticket price · ${booking.ticketCount} ` +
        `${booking.ticketCount === 1 ? "ticket" : "tickets"}`,

      amount: refund.ticketAmount,

      isRefundable: true,

      isDeduction: false,
    },
    {
      key: "CONVENIENCE_FEE",

      label: "Convenience fee + GST",

      subtitle: "Non-refundable",

      amount: refund.convenienceFee,

      isRefundable: false,

      isDeduction: false,
    },
    {
      key: "TOTAL_PAID",

      label: "Total paid",

      amount: refund.paidAmount,

      isDeduction: false,
    },
    {
      key: "CANCELLATION_CHARGE",

      label:
        `Cancellation charge (${refund.cancellationPercentage}% of ticket)`,

      amount: refund.cancellationCharge,

      isDeduction: true,
    },
    {
      key: "NON_REFUNDABLE_FEE",

      label: "Convenience fee + GST",

      amount: refund.nonRefundableAmount,

      isDeduction: true,
    },
    {
      key: "REFUND_AMOUNT",

      label: "Refund amount",

      amount: refund.refundAmount,

      isDeduction: false,
    },
  ];

  // ============================================
  // STEP 7 - FINAL RESPONSE
  // ============================================

  return {
    bookingId: booking.id,

    bookingNumber: booking.bookingNumber,

    ticketCount: booking.ticketCount,

    totalPaid: refund.paidAmount,

    canCancel: true,

    // ==========================================
    // EVENT CARD
    // ==========================================

    event: {
      id: booking.event.id,

      title: booking.event.title,

      imageUrl:
        booking.event.photos[0]?.photoUrl ??
        null,

      eventDurationType:
        booking.event.eventDurationType,

      eventDateId: booking.eventDateId,

      startDateTime:
        booking.eventDate.startDateTime,

      endDateTime:
        booking.eventDate.endDateTime,

      timezone:
        booking.eventDate.timezone,

      location,
    },

    // ==========================================
    // REFUND SUMMARY
    // ==========================================

    refundSummary: {
      title: refund.isRefundEligible
        ? `You can get ₹${refund.refundAmount.toLocaleString("en-IN")} back`
        : "No refund applicable",

      description: refund.refundDescription,

      remainingDays: refund.remainingDays,

      refundPercentage: refund.refundPercentage,

      cancellationPercentage:
        refund.cancellationPercentage,

      ticketAmount: refund.ticketAmount,

      platformFee: refund.platformFee,

      gstAmount: refund.gstAmount,

      convenienceFee: refund.convenienceFee,

      paidAmount: refund.paidAmount,

      cancellationCharge:
        refund.cancellationCharge,

      nonRefundableAmount:
        refund.nonRefundableAmount,

      totalDeduction: refund.totalDeduction,

      refundAmount: refund.refundAmount,

      isRefundEligible: refund.isRefundEligible,
    },

    // ==========================================
    // CANCELLATION POLICY
    // ==========================================

    cancellationPolicyType:
      resolveCancellationPolicy(booking),

    cancellationPolicy:
      refund.cancellationPolicy,

    // ==========================================
    // REFUND BREAKDOWN
    // ==========================================

    refundBreakdown,

    reasonRequired: false,

    refundMethods,

    calculatedAt: now,
  };
};

// ======================================================
// 2. CANCEL EVENT BOOKING
// ======================================================

export const cancelEventBookingService = async ({
  userId,
  bookingId,
  reason,
  refundMethod,
  expectedRefundAmount,
}: CancelEventBookingInput) => {
  return withTransactionRetry(() =>
    prisma.$transaction(
      async (tx) => {
        // ============================================
        // STEP 1 - GET USER BOOKING
        // ============================================

        const booking =
          await tx.eventBooking.findFirst({
            where: {
              id: bookingId,
              userId,
            },

            select: cancellationBookingSelect,
          });

        if (!booking) {
          throw new EventCancellationError(
            404,
            "Event booking not found",
          );
        }

        // ============================================
        // STEP 2 - VALIDATE CANCELLATION
        // ============================================

        const now = new Date();

        validateBookingCancellation(
          booking,
          now,
        );

        // ============================================
        // STEP 3 - RECALCULATE REFUND
        // ============================================

        // ============================================
// STEP 3 - RECALCULATE REFUND
// ============================================

const refund = calculateBookingRefund(
  booking,
  now,
);

        // Prevent cancellation if refund has changed
        // since the user viewed the preview.

        if (
          !new Prisma.Decimal(
            expectedRefundAmount,
          ).equals(refund.refundAmount)
        ) {
          throw new EventCancellationError(
            409,
            "Refund amount has changed. Please refresh the cancellation preview",
          );
        }

        // ============================================
        // STEP 4 - VALIDATE REFUND METHOD
        // ============================================

        const hasRefund =
          refund.refundAmount > 0;

        if (hasRefund && !refundMethod) {
          throw new EventCancellationError(
            400,
            "Please select a refund method",
          );
        }

        const isWalletRefund =
          hasRefund &&
          refundMethod ===
            EventRefundMethod.WALLET;

        const isBankRefund =
          hasRefund &&
          refundMethod ===
            EventRefundMethod.BANK_TRANSFER;

        // ============================================
        // STEP 5 - VALIDATE BANK PAYOUT OWNERSHIP
        // ============================================

     

        // ============================================
        // STEP 6 - DETERMINE FINAL STATUS
        // ============================================

        const bookingStatus = isWalletRefund
          ? EventBookingStatus.REFUNDED
          : isBankRefund
            ? EventBookingStatus.REFUND_PENDING
            : EventBookingStatus.CANCELLED;

        const refundStatus = isWalletRefund
          ? EventBookingRefundStatus.REFUNDED
          : isBankRefund
            ? EventBookingRefundStatus.REQUESTED
            : EventBookingRefundStatus.NOT_REQUESTED;

        // ============================================
        // STEP 7 - UPDATE BOOKING
        // ============================================

        // Conditional update prevents the same booking
        // from being cancelled/refunded twice.

        const updatedBooking =
          await tx.eventBooking.updateMany({
            where: {
              id: booking.id,

              userId,

              status:
                EventBookingStatus.CONFIRMED,

              cancelledAt: null,

              refundStatus:
                EventBookingRefundStatus.NOT_REQUESTED,
            },

            data: {
              status: bookingStatus,

              cancelledAt: now,

              cancellationReason:
                reason?.trim() || null,

              refundEligible: hasRefund,

              refundAmount:
                new Prisma.Decimal(
                  refund.refundAmount,
                ),

              refundPercentage:
                new Prisma.Decimal(
                  refund.refundPercentage,
                ),

              cancellationCharge:
                new Prisma.Decimal(
                  refund.cancellationCharge,
                ),

              refundMethod: hasRefund
                ? refundMethod
                : null,

              refundStatus,

              refundReason:
                reason?.trim() ||
                "User cancelled event booking",

            refundPayoutMethodId: null,

              refundRequestedAt:
                hasRefund ? now : null,

              refundedAt:
                isWalletRefund ? now : null,

              refundProcessedAt:
                isWalletRefund ? now : null,
            },
          });

        if (updatedBooking.count !== 1) {
          throw new EventCancellationError(
            409,
            "Booking has already been cancelled or updated",
          );
        }

        // ============================================
        // STEP 8 - CANCEL ALL BOOKING TICKETS
        // ============================================

        const cancelledTickets =
          await tx.eventBookingTicket.updateMany({
            where: {
              bookingId: booking.id,

              status:
                EventTicketStatus.CONFIRMED,

              checkedInAt: null,
            },

            data: {
              status:
                EventTicketStatus.CANCELLED,

              cancelledAt: now,

              cancellationReason:
                reason?.trim() ||
                "Booking cancelled by user",

              cancelledById: userId,

              cancelledByType:
                EventBookingActorType.USER,
            },
          });

        if (
          cancelledTickets.count !==
          booking.tickets.length
        ) {
          throw new EventCancellationError(
            409,
            "Booking ticket status has changed",
          );
        }

        // ============================================
        // STEP 9 - RELEASE TICKET INVENTORY
        // ============================================

        // const ticketQuantityByType =
        //   new Map<EventTicketType, number>();

        // for (const ticket of booking.tickets) {
        //   const currentQuantity =
        //     ticketQuantityByType.get(
        //       ticket.ticketType,
        //     ) ?? 0;

        //   ticketQuantityByType.set(
        //     ticket.ticketType,
        //     currentQuantity + 1,
        //   );
        // }

        // for (const [
        //   ticketType,
        //   quantity,
        // ] of ticketQuantityByType) {
        //   const releasedInventory =
        //     await tx.eventTicketInventory.updateMany({
        //       where: {
        //         eventDateId:
        //           booking.eventDateId,

        //         ticketType,

        //         bookedQuantity: {
        //           gte: quantity,
        //         },
        //       },

        //       data: {
        //         bookedQuantity: {
        //           decrement: quantity,
        //         },
        //       },
        //     });

        //   if (
        //     releasedInventory.count !== 1
        //   ) {
        //     throw new EventCancellationError(
        //       409,
        //       "Ticket inventory is inconsistent",
        //     );
        //   }
        // }

        // ============================================
        // STEP 10 - WALLET REFUND
        // ============================================

        let walletRefund: {
          walletId: string;

          transactionId: string;

          balanceBefore: number;

          creditedAmount: number;

          balanceAfter: number;
        } | null = null;

        if (isWalletRefund) {
          const refundDecimal =
            new Prisma.Decimal(
              refund.refundAmount,
            );

          // Create wallet if user does not have one.
          // Otherwise increment existing balance.

          const wallet = await tx.wallet.upsert({
            where: {
              userId,
            },

            create: {
              userId,

              balance: refundDecimal,
            },

            update: {
              balance: {
                increment: refundDecimal,
              },
            },
          });

          const balanceAfter =
            wallet.balance;

          const balanceBefore =
            balanceAfter.minus(
              refundDecimal,
            );

          // ========================================
          // CREATE WALLET TRANSACTION
          // ========================================

          const walletTransaction =
            await tx.walletTransaction.create({
              data: {
                walletId: wallet.id,

                amount: refundDecimal,

                type: TransactionType.REFUND,

                status:
                  TransactionStatus.SUCCESS,

                source:
                  TransactionSource.DATE_PLAN_REFUND,

                referenceId: booking.id,

                description:
                  `Event cancellation refund - ${
                    booking.event.title ??
                    booking.bookingNumber
                  }`,

                balanceBefore,

                balanceAfter,
              },
            });

          // Save wallet transaction reference
          // against the event booking.

          await tx.eventBooking.update({
            where: {
              id: booking.id,
            },

            data: {
              refundReferenceId:
                walletTransaction.id,
            },
          });

          walletRefund = {
            walletId: wallet.id,

            transactionId:
              walletTransaction.id,

            balanceBefore:
              balanceBefore.toNumber(),

            creditedAmount:
              refund.refundAmount,

            balanceAfter:
              balanceAfter.toNumber(),
          };
        }

        // ============================================
        // STEP 11 - CREATE BOOKING HISTORY
        // ============================================

        await tx.eventBookingHistory.create({
          data: {
            bookingId: booking.id,

            action: "BOOKING_CANCELLED",

            previousStatus: booking.status,

            newStatus: bookingStatus,

            actorType:
              EventBookingActorType.USER,

            actorId: userId,

            reason:
              reason?.trim() || null,

            description:
              "Event booking cancelled by user",

            previousData: {
              status: booking.status,

              refundStatus:
                booking.refundStatus,
            },

            newData: {
              status: bookingStatus,

              refundStatus,

              refundPercentage:
                refund.refundPercentage,

              refundAmount:
                refund.refundAmount,

              cancellationCharge:
                refund.cancellationCharge,

              refundMethod: hasRefund
                ? refundMethod ?? null
                : null,
            },

            metadata: {
              cancelledTickets:
                cancelledTickets.count,

              remainingDays:
                refund.remainingDays,
            },
          },
        });

        // ============================================
        // STEP 12 - REFUND HISTORY
        // ============================================

        if (hasRefund) {
          await tx.eventBookingHistory.create({
            data: {
              bookingId: booking.id,

              action: isWalletRefund
                ? "WALLET_REFUND_COMPLETED"
                : "BANK_REFUND_REQUESTED",

              previousStatus: bookingStatus,

              newStatus: bookingStatus,

              actorType:
                EventBookingActorType.SYSTEM,

              description: isWalletRefund
                ? "Refund credited to user wallet"
                : "Bank refund request created for admin",

              metadata: {
                refundAmount:
                  refund.refundAmount,

                refundPercentage:
                  refund.refundPercentage,

                refundMethod:
                  refundMethod ?? null,

                walletTransactionId:
                  walletRefund?.transactionId ??
                  null,
              },
            },
          });
        }

        // ============================================
        // STEP 13 - RETURN RESPONSE
        // ============================================

        return {
          bookingId: booking.id,

          bookingNumber:
            booking.bookingNumber,

          eventId: booking.eventId,

          eventDateId:
            booking.eventDateId,

          eventTitle:
            booking.event.title,

          status: bookingStatus,

          cancelledAt: now,

          cancellationReason:
            reason?.trim() || null,

          cancelledTickets:
            cancelledTickets.count,

         refund: {
  method: hasRefund
    ? refundMethod
    : null,

  status: refundStatus,

  percentage: refund.refundPercentage,

  cancellationPercentage:
    refund.cancellationPercentage,

  ticketAmount: refund.ticketAmount,

  platformFee: refund.platformFee,

  gstAmount: refund.gstAmount,

  convenienceFee: refund.convenienceFee,

  paidAmount: refund.paidAmount,

  refundAmount: refund.refundAmount,

  cancellationCharge:
    refund.cancellationCharge,

  nonRefundableAmount:
    refund.nonRefundableAmount,

  totalDeduction: refund.totalDeduction,

  isRefundEligible:
    refund.isRefundEligible,

  refundedAt:
    isWalletRefund ? now : null,
},

          wallet: walletRefund,

          bankTransfer: isBankRefund
            ? {
               

                requestStatus:
                  "PENDING_ADMIN_APPROVAL",

                requestedAt: now,

                message:
                  "Your bank refund request has been submitted",
              }
            : null,

          message: isWalletRefund
            ? "Booking cancelled and refund credited to your wallet"
            : isBankRefund
              ? "Booking cancelled and bank refund request submitted"
              : "Booking cancelled successfully. No refund is applicable",
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,

        maxWait: 5000,

        timeout: 15000,
      },
    ),
  );
};

// ======================================================
// 3. GET REFUND STATUS
// ======================================================

const getRefundDisplayId = (bookingId: string) => {
  const digest = createHash("sha256").update(bookingId).digest();
  const code = (digest.readUIntBE(0, 6) % 36 ** 8)
    .toString(36)
    .toUpperCase()
    .padStart(8, "0");
  return `REF_${code}`;
};

export const getEventRefundStatusService = async ({
  userId,
  bookingId,
}: RefundStatusInput) => {
  const booking =
    await prisma.eventBooking.findFirst({
      where: {
        id: bookingId,
        userId,
      },

      select: {
        id: true,

        bookingNumber: true,

        status: true,

        paidAmount: true,

        cancelledAt: true,

        cancellationReason: true,

        cancellationCharge: true,

        refundEligible: true,

        refundMethod: true,

        refundPercentage: true,

        refundAmount: true,

        refundStatus: true,

        refundRequestedAt: true,

        refundProcessedAt: true,

        refundedAt: true,

        refundReferenceId: true,

        event: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

  if (!booking) {
    throw new EventCancellationError(
      404,
      "Event booking not found",
    );
  }

  if (!booking.cancelledAt) {
    throw new EventCancellationError(
      400,
      "This booking has not been cancelled",
    );
  }

  return {
    bookingId: booking.id,

    bookingNumber:
      booking.bookingNumber,

    event: booking.event,

    bookingStatus: booking.status,

    cancelledAt: booking.cancelledAt,

    cancellationReason:
      booking.cancellationReason,

    refund: {
      method: booking.refundMethod,

      status: booking.refundStatus,

      isRefundEligible:
        booking.refundEligible,

      percentage:
        booking.refundPercentage?.toNumber() ??
        0,

      paidAmount:
        roundMoney(booking.paidAmount),

      amount:
        booking.refundAmount?.toNumber() ??
        0,

      cancellationCharge:
        booking.cancellationCharge?.toNumber() ??
        0,

      requestedAt:
        booking.refundRequestedAt,

      processedAt:
        booking.refundProcessedAt,

      refundedAt: booking.refundedAt,

      refId: getRefundDisplayId(booking.id),

      referenceId:
        booking.refundReferenceId,
    },
  };
};
