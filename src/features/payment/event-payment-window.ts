export const eventPaymentWindowMs = 10 * 60 * 1000;

export class PendingEventPaymentError extends Error {
  constructor(readonly data: {
    bookingId: string;
    bookingNumber: string;
    totalAmount: number;
    ticketCount: number;
    expiresAt: Date;
  }) {
    super("You have an incomplete payment for this event. Would you like to resume?");
  }

  response() {
    return {
      success: false,
      code: "PAYMENT_PENDING",
      message: this.message,
      data: {
        ...this.data,
        canRetryPayment: true,
        expiresInSeconds: Math.max(0, Math.ceil((this.data.expiresAt.getTime() - Date.now()) / 1000)),
      },
    };
  }
}
