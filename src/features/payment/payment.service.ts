// import axios from "axios";

// import { getAccessToken } from "./payment.utils";

// import { activatePackage } from "./handlers/package.handler";
// import { creditWallet } from "./handlers/wallet.handler";
// import { creditBoost } from "./handlers/boost.handler";
// import { createWaitlist } from "./handlers/waitlist.handler";
// import { creditRoseHandler } from "../purchaseStore/handlers/creditRose.handler";
// import { creditBoostHandler } from "../purchaseStore/handlers/creditBoost.handler";
// import { creditComplimentHandler } from "../purchaseStore/handlers/creditCompliment.handler";
// import { creditDatePlanHandler } from "../purchaseStore/handlers/creditDatePlan.handler";
// import { confirmEventBooking, confirmsEventBooking } from "./handlers/event.handler";

// //CREATE PAYMENT LINK
// export async function createPaymentLink(userId: string, body: any) {
//   const accessToken = await getAccessToken();

//   let amount = 0;
//   let priceId: string | null = null;

//   switch (body.purpose) {
//     case PaymentPurpose.WAITLIST: {
//       const waitlist = await prisma.launchConfig.findFirst({
//         select: {
//           finalPrice: true,
//           waitlistEnabled: true,
//         },
//       });

//       if (!waitlist) {
//         throw new Error("Launch configuration not found");
//       }

//       if (!waitlist.waitlistEnabled) {
//         throw new Error("Waitlist is closed");
//       }

//       amount = Number(waitlist.finalPrice);
//       break;
//     }

//     case PaymentPurpose.PACKAGE: {
//       // ✅ FIXED: Find package by slug and billing cycle
//       const pkg = await prisma.package.findUnique({
//         where: { slug: body.packageSlug }, // User sends slug like "premium"
//       });

//       console.log("pkg : ", pkg);

//       if (!pkg || !pkg.active) {
//         throw new Error("Package not found or inactive");
//       }

//       // Find specific price for the billing cycle
//       const package_price = await prisma.packagePrice.findUnique({
//         where: {
//           packageId_billingCycle: {
//             packageId: pkg.id,
//             billingCycle: body.billingCycle, // User sends billing cycle
//           },
//         },
//       });

//       console.log("package_price : ", package_price);

//       if (!package_price || !package_price.active) {
//         throw new Error("Price not available for this billing cycle");
//       }

//       amount = Number(package_price.price);
//       priceId = package_price.id; // Store priceId for payment creation
//       break;
//     }

//     case PaymentPurpose.BOOST: {
//       const boost = await prisma.boostOption.findUnique({
//         where: { id: body.boostPackageId },
//         select: { totalPrice: true },
//       });

//       if (!boost) throw new Error("Boost package not found");

//       amount = Number(boost.totalPrice);
//       break;
//     }

//     case PaymentPurpose.PURCHASE_STORE: {
//       const storePack = await prisma.storePack.findUnique({
//         where: {
//           id: body.storePackId,
//         },
//       });

//       if (!storePack) {
//         throw new Error("Store pack not found");
//       }

//       if (!storePack.isActive) {
//         throw new Error("Store pack is inactive");
//       }

//       amount = Number(storePack.totalPrice);
//       priceId = storePack.id;
//       break;
//     }
//     // ==========================================
//     // EVENT BOOKING
//     // ==========================================

//   case PaymentPurpose.EVENT_BOOKING: {
//   console.log("========== EVENT BOOKING DEBUG ==========");
//   console.log("EVENT BOOKING BODY:", body);
//   console.log("EVENT ID:", body.eventId);

//   // ==========================================
//   // 1. GET EVENT
//   // ==========================================

//   const event = await prisma.event.findUnique({
//     where: {
//       id: body.eventId,
//     },
//     select: {
//       id: true,
//       status: true,

//       menCapacity: true,
//       womenCapacity: true,
//       otherCapacity: true,

//       menEntryPrice: true,
//       womenEntryPrice: true,
//       otherEntryPrice: true,

//       menDiscountedPrice: true,
//       womenDiscountedPrice: true,
//       otherDiscountedPrice: true,

//       discountPercentage: true,
//     },
//   });

//   if (!event) {
//     throw new Error("Event not found");
//   }

//   // ==========================================
//   // 2. EVENT MUST BE LIVE
//   // ==========================================

//   if (event.status !== EventStatus.LIVE) {
//     throw new Error("Event is not live");
//   }

//   // ==========================================
//   // 3. GET TICKET COUNTS
//   // ==========================================
//   //
//   // Frontend sends:
//   //
//   // menTicketCount
//   // womenTicketCount
//   // otherTicketCount
//   //
//   // Example:
//   //
//   // MEN   = 2
//   // WOMEN = 1
//   // OTHER = 1
//   //
//   // Total = 4
//   //
//   // ==========================================

//   const menTicketCount = Number(
//     body.menTicketCount ?? 0,
//   );

//   const womenTicketCount = Number(
//     body.womenTicketCount ?? 0,
//   );

//   const otherTicketCount = Number(
//     body.otherTicketCount ?? 0,
//   );

//   // ==========================================
//   // 4. VALIDATE COUNTS
//   // ==========================================

//   if (
//     !Number.isInteger(menTicketCount) ||
//     !Number.isInteger(womenTicketCount) ||
//     !Number.isInteger(otherTicketCount)
//   ) {
//     throw new Error(
//       "Ticket count must be a valid integer",
//     );
//   }

//   if (
//     menTicketCount < 0 ||
//     womenTicketCount < 0 ||
//     otherTicketCount < 0
//   ) {
//     throw new Error(
//       "Ticket count cannot be negative",
//     );
//   }

//   const ticketCount =
//     menTicketCount +
//     womenTicketCount +
//     otherTicketCount;

//   if (ticketCount <= 0) {
//     throw new Error(
//       "At least one ticket is required",
//     );
//   }

//   console.log("========== TICKET COUNTS ==========");
//   console.log("MEN:", menTicketCount);
//   console.log("WOMEN:", womenTicketCount);
//   console.log("OTHER:", otherTicketCount);
//   console.log("TOTAL:", ticketCount);

//   // ==========================================
//   // 5. GET FINAL PRICE FOR EACH TYPE
//   // ==========================================

//   const getFinalTicketPrice = (
//     ticketType: "MEN" | "WOMEN" | "OTHER",
//     entryPrice: any,
//     discountedPrice: any,
//   ) => {
//     if (entryPrice === null) {
//       throw new Error(
//         `${ticketType} ticket entry price is not available`,
//       );
//     }

//     return discountedPrice !== null
//       ? Number(discountedPrice)
//       : Number(entryPrice);
//   };

//   // ==========================================
//   // MEN PRICE
//   // ==========================================

//   let menPrice = 0;

//   if (menTicketCount > 0) {
//     menPrice = getFinalTicketPrice(
//       "MEN",
//       event.menEntryPrice,
//       event.menDiscountedPrice,
//     );
//   }

//   // ==========================================
//   // WOMEN PRICE
//   // ==========================================

//   let womenPrice = 0;

//   if (womenTicketCount > 0) {
//     womenPrice = getFinalTicketPrice(
//       "WOMEN",
//       event.womenEntryPrice,
//       event.womenDiscountedPrice,
//     );
//   }

//   // ==========================================
//   // OTHER PRICE
//   // ==========================================

//   let otherPrice = 0;

//   if (otherTicketCount > 0) {
//     otherPrice = getFinalTicketPrice(
//       "OTHER",
//       event.otherEntryPrice,
//       event.otherDiscountedPrice,
//     );
//   }

//   console.log("========== TICKET PRICES ==========");
//   console.log("MEN PRICE:", menPrice);
//   console.log("WOMEN PRICE:", womenPrice);
//   console.log("OTHER PRICE:", otherPrice);

//   // ==========================================
//   // 6. CHECK MEN CAPACITY
//   // ==========================================

//   if (menTicketCount > 0) {
//     if (
//       event.menCapacity === null ||
//       event.menCapacity <= 0
//     ) {
//       throw new Error(
//         "MEN ticket capacity is not available",
//       );
//     }

//     const bookedMen =
//       await prisma.eventBookingTicket.count({
//         where: {
//           booking: {
//             eventId: event.id,
//           },

//           ticketType: "MEN",

//           status: {
//             in: [
//               "PENDING",
//               "CONFIRMED",
//             ],
//           },
//         },
//       });

//     const remainingMen =
//       Math.max(
//         event.menCapacity - bookedMen,
//         0,
//       );

//     console.log("MEN CAPACITY:", event.menCapacity);
//     console.log("MEN BOOKED:", bookedMen);
//     console.log("MEN REMAINING:", remainingMen);

//     if (menTicketCount > remainingMen) {
//       throw new Error(
//         `Only ${remainingMen} MEN ticket(s) available`,
//       );
//     }
//   }

//   // ==========================================
//   // 7. CHECK WOMEN CAPACITY
//   // ==========================================

//   if (womenTicketCount > 0) {
//     if (
//       event.womenCapacity === null ||
//       event.womenCapacity <= 0
//     ) {
//       throw new Error(
//         "WOMEN ticket capacity is not available",
//       );
//     }

//     const bookedWomen =
//       await prisma.eventBookingTicket.count({
//         where: {
//           booking: {
//             eventId: event.id,
//           },

//           ticketType: "WOMEN",

//           status: {
//             in: [
//               "PENDING",
//               "CONFIRMED",
//             ],
//           },
//         },
//       });

//     const remainingWomen =
//       Math.max(
//         event.womenCapacity - bookedWomen,
//         0,
//       );

//     console.log(
//       "WOMEN CAPACITY:",
//       event.womenCapacity,
//     );

//     console.log(
//       "WOMEN BOOKED:",
//       bookedWomen,
//     );

//     console.log(
//       "WOMEN REMAINING:",
//       remainingWomen,
//     );

//     if (
//       womenTicketCount > remainingWomen
//     ) {
//       throw new Error(
//         `Only ${remainingWomen} WOMEN ticket(s) available`,
//       );
//     }
//   }

//   // ==========================================
//   // 8. CHECK OTHER CAPACITY
//   // ==========================================

//   if (otherTicketCount > 0) {
//     if (
//       event.otherCapacity === null ||
//       event.otherCapacity <= 0
//     ) {
//       throw new Error(
//         "OTHER ticket capacity is not available",
//       );
//     }

//     const bookedOther =
//       await prisma.eventBookingTicket.count({
//         where: {
//           booking: {
//             eventId: event.id,
//           },

//           ticketType: "OTHER",

//           status: {
//             in: [
//               "PENDING",
//               "CONFIRMED",
//             ],
//           },
//         },
//       });

//     const remainingOther =
//       Math.max(
//         event.otherCapacity - bookedOther,
//         0,
//       );

//     console.log(
//       "OTHER CAPACITY:",
//       event.otherCapacity,
//     );

//     console.log(
//       "OTHER BOOKED:",
//       bookedOther,
//     );

//     console.log(
//       "OTHER REMAINING:",
//       remainingOther,
//     );

//     if (
//       otherTicketCount > remainingOther
//     ) {
//       throw new Error(
//         `Only ${remainingOther} OTHER ticket(s) available`,
//       );
//     }
//   }

//   // ==========================================
//   // 9. CALCULATE TOTAL TICKET AMOUNT
//   // ==========================================

//   const totalAmount =
//     menPrice * menTicketCount +
//     womenPrice * womenTicketCount +
//     otherPrice * otherTicketCount;

//   const ticketAmount = totalAmount;

//   console.log(
//     "========== PRICE CALCULATION ==========",
//   );

//   console.log(
//     "MEN:",
//     menTicketCount,
//     "*",
//     menPrice,
//   );

//   console.log(
//     "WOMEN:",
//     womenTicketCount,
//     "*",
//     womenPrice,
//   );

//   console.log(
//     "OTHER:",
//     otherTicketCount,
//     "*",
//     otherPrice,
//   );

//   console.log(
//     "TICKET COUNT:",
//     ticketCount,
//   );

//   console.log(
//     "TOTAL AMOUNT:",
//     totalAmount,
//   );

//   // ==========================================
//   // 10. CREATE BOOKING
//   // ==========================================

//   const bookingNumber =
//     `EVT_${Date.now()}_${randomUUID()
//       .replace(/-/g, "")
//       .slice(0, 8)}`;

//   const booking =
//     await prisma.eventBooking.create({
//       data: {
//         userId,
//         eventId: event.id,

//         bookingNumber,

//         ticketCount,

//         ticketAmount,

//         totalAmount,

//         paidAmount: 0,

//         status: EventBookingStatus.PENDING,

//         tickets: {
//           create: [
//             // ==================================
//             // MEN TICKETS
//             // ==================================

//             ...Array.from(
//               {
//                 length: menTicketCount,
//               },
//               () => ({
//                 ticketId:
//                   `TKT_${Date.now()}_${randomUUID()
//                     .replace(/-/g, "")
//                     .slice(0, 8)}`,

//                 ticketType: "MEN" as const,

//                 ticketAmount: menPrice,

//                 status: "PENDING" as const,
//               }),
//             ),

//             // ==================================
//             // WOMEN TICKETS
//             // ==================================

//             ...Array.from(
//               {
//                 length: womenTicketCount,
//               },
//               () => ({
//                 ticketId:
//                   `TKT_${Date.now()}_${randomUUID()
//                     .replace(/-/g, "")
//                     .slice(0, 8)}`,

//                 ticketType: "WOMEN" as const,

//                 ticketAmount: womenPrice,

//                 status: "PENDING" as const,
//               }),
//             ),

//             // ==================================
//             // OTHER TICKETS
//             // ==================================

//             ...Array.from(
//               {
//                 length: otherTicketCount,
//               },
//               () => ({
//                 ticketId:
//                   `TKT_${Date.now()}_${randomUUID()
//                     .replace(/-/g, "")
//                     .slice(0, 8)}`,

//                 ticketType: "OTHER" as const,

//                 ticketAmount: otherPrice,

//                 status: "PENDING" as const,
//               }),
//             ),
//           ],
//         },
//       },

//       include: {
//         tickets: true,
//       },
//     });

//   console.log(
//     "========== EVENT BOOKING CREATED ==========",
//   );

//   console.log(
//     "Booking ID:",
//     booking.id,
//   );

//   console.log(
//     "Booking Number:",
//     booking.bookingNumber,
//   );

//   console.log(
//     "Ticket Count:",
//     booking.ticketCount,
//   );

//   console.log(
//     "Tickets:",
//     booking.tickets,
//   );

//   // ==========================================
//   // 11. PAYMENT AMOUNT
//   // ==========================================

//   amount = totalAmount;

//   break;
// }
//     default:
//       throw new Error("Invalid payment purpose");
//   }

//   // Fetch authenticated user details
// const user = await prisma.user.findUnique({
//   where: {
//     id: userId,
//   },
//   select: {
//     id: true,
//     gender: true,
//     full_name: true,
//     email: true,
//     phone_number: true,
//   },
// });

// if (!user) {
//   throw new Error("User not found");
// }

//   const orderId = `ORD_${Date.now()}_${randomUUID().replace(/-/g, "")}`;

//   const payload = {
//     subAmount: amount,
//     isPartialPaymentAllowed: false,
//     description: body.description,
//     source: "API",
//     order_id: orderId,

//     successURL:
//       "https://dating-app-backend-plum.vercel.app/api/payments/return",
//     failureURL:
//       "https://dating-app-backend-plum.vercel.app/api/payments/return",

//     customer: {
//       customerId: userId,
//       name: user.full_name,
//       email: user.email,
//       phone: user.phone_number?.replace("+91", ""),
//     },

//     udf: {
//       udf1: userId,
//       udf2: body.purpose ?? "",
//     },
//   };

//   console.log("payload : ", payload);

//   const { data } = await axios.post(
//     "https://uatoneapi.payu.in/payment-links/",
//     payload,
//     {
//       headers: {
//         Authorization: `Bearer ${accessToken}`,
//         merchantId: process.env.PAYU_MERCHANT_ID!,
//       },
//     },
//   );

//   await prisma.payment.create({
//     data: {
//       userId,
//       amount: amount,
//       payment_id: data.guid,
//       transactionId: orderId,
//       status: PaymentStatus.PENDING,
//       purpose: body.purpose,
//       packagePriceId: priceId,

//       gatewayResponse: data,
//     },
//   });

//   return data;
// }

// export async function paymentWebhookService(payload: any) {
//   const payment_id = payload.txnid;
//   const status = payload.status;
//   console.log("========== PAYMENT WEBHOOK DEBUG ==========");
//   console.log("PayU txnid:", payment_id);
//   console.log("PayU status:", status);
//   // Use transaction with optimistic locking to prevent race conditions
//   const result = await prisma.$transaction(
//     async (tx) => {
//       // Lock the payment row for update
//       const payment = await tx.payment.findUnique({
//         where: { payment_id },
//       });
//       console.log("========== PAYMENT FOUND ==========");
//       console.log("Payment:", payment);
//       console.log("Payment DB ID:", payment?.id);
//       console.log("Payment payment_id:", payment?.payment_id);
//       console.log("Payment transactionId:", payment?.transactionId);
//       console.log("Payment purpose:", payment?.purpose);
//       if (!payment) {
//         throw new Error("Payment not found");
//       }

//       // Check idempotency with status check AND version/updatedAt check
//       if (payment.status === PaymentStatus.COMPLETED) {
//         console.log(`Payment ${payment_id} already processed`);
//         return { success: true, alreadyProcessed: true };
//       }

//       // Update payment status with optimistic locking
//       const updatedPayment = await tx.payment.update({
//         where: {
//           id: payment.id,
//           status: { not: PaymentStatus.COMPLETED },
//         },
//         data: {
//           status:
//             status === "success"
//               ? PaymentStatus.COMPLETED
//               : PaymentStatus.FAILED,

//           paidAt: status === "success" ? new Date() : null,

//           gatewayResponse: payload,
//         },
//       });
//       console.log("========== PAYMENT UPDATED ==========");
//       console.log("Updated Payment ID:", updatedPayment.id);
//       console.log("Updated Payment payment_id:", updatedPayment.payment_id);
//       console.log(
//         "Updated Payment transactionId:",
//         updatedPayment.transactionId,
//       );
//       console.log("Updated Payment status:", updatedPayment.status);
//       console.log("Updated Payment purpose:", updatedPayment.purpose);
//       if (updatedPayment.status !== PaymentStatus.COMPLETED) {
//         return { success: false, reason: "payment_failed" };
//       }

//       // Process based on purpose
//       switch (updatedPayment.purpose) {
//         case PaymentPurpose.WAITLIST:
//           await createWaitlist(tx, updatedPayment);
//           break;
//         case PaymentPurpose.PACKAGE:
//           await activatePackage(tx, updatedPayment);
//           break;
//         case PaymentPurpose.BOOST:
//           await creditBoost(tx, updatedPayment);
//           break;
//         case PaymentPurpose.WALLET:
//           await creditWallet(tx, updatedPayment);
//           break;
//         case PaymentPurpose.PURCHASE_STORE:
//           console.log("into the hte purchase store webhook");
//           const storePack = await tx.storePack.findUnique({
//             where: {
//               id: payment.packagePriceId!,
//             },
//           });

//           if (!storePack) {
//             throw new Error("Store pack not found");
//           }

//           switch (storePack.itemType) {
//             case StoreItemType.ROSE:
//               await creditRoseHandler({
//                 tx,
//                 userId: updatedPayment.userId,
//                 storePack,
//                 paymentMethod: PurchasePaymentMethod.PAYMENT_GATEWAY,
//                 walletTransactionId: undefined,
//                 paymentId: updatedPayment.id,
//               });
//               break;

//             case StoreItemType.BOOST:
//               await creditBoostHandler({
//                 tx,
//                 userId: updatedPayment.userId,
//                 storePack,
//                 paymentMethod: PurchasePaymentMethod.PAYMENT_GATEWAY,
//                 walletTransactionId: undefined,
//                 paymentId: updatedPayment.id,
//               });
//               break;

//             case StoreItemType.COMPLIMENT:
//               await creditComplimentHandler({
//                 tx,
//                 userId: updatedPayment.userId,
//                 storePack,
//                 paymentMethod: PurchasePaymentMethod.PAYMENT_GATEWAY,
//                 walletTransactionId: undefined,
//                 paymentId: updatedPayment.id,
//               });
//               break;

//             case StoreItemType.DATE_PLAN:
//               await creditDatePlanHandler({
//                 tx,
//                 userId: updatedPayment.userId,
//                 storePack,
//                 paymentMethod: PurchasePaymentMethod.PAYMENT_GATEWAY,
//                 walletTransactionId: undefined,
//                 paymentId: updatedPayment.id,
//               });
//               break;
//           }
//           break;
//         case PaymentPurpose.EVENT_BOOKING:
//           console.log("========== EVENT BOOKING PAYMENT DEBUG ==========");

//           console.log(
//             "Payment ID being sent to confirmEventBooking:",
//             updatedPayment.id,
//           );

//           console.log("Payment User ID:", updatedPayment.userId);

//           console.log("Payment Amount:", updatedPayment.amount);

//           await confirmEventBooking(tx, updatedPayment);

//           console.log("confirmEventBooking FINISHED");

//           break;
//       }

//       return { success: true, alreadyProcessed: false };
//     },
//     {
//       maxWait: 10000,
//       timeout: 30000,
//       isolationLevel: "Serializable", // Add serializable isolation for extra safety
//     },
//   );

//   return result;
// }

import { razorpay } from "../../config/razorpay";
import { prisma } from "../../prisma/prismaClient";
import {
  EventBookingStatus,
  EventBookingPaymentStatus,
  EventStatus,
  PaymentPurpose,
  PaymentStatus,
  Prisma,
  PurchasePaymentMethod,
  StoreItemType,
} from "@prisma/client";
import { randomInt, randomUUID } from "node:crypto";
import {
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from "./payment.utils";

import type {
  CreatePaymentsOrderDTO,
  VerifyPaymentsDTO,
} from "./payment.validation";

import type { RazorpayWebhookPayload } from "./payment.types";
import { confirmsEventBooking } from "./handlers/event.handler";

import { calculateEventCheckoutWithTx } from "../user/events/userEvent.service";
import { eventPaymentWindowMs } from "./event-payment-window";
import { expireUnpaidEventBookings } from "./event-booking-expiry";

import type { TicketInput } from "../user/events/userEvent.types";

// ============================================
// MONEY HELPERS
// ============================================

const convertToPaise = (amount: number): number => {
  return Math.round(amount * 100);
};

const convertFromPaise = (amount: number): number => {
  return amount / 100;
};

// ✅ NEW CHANGE
// Used only to safely round money values
// to 2 decimal places.
const roundAmount = (amount: number): number => {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
};

// ============================================
// CREATE EVENT BOOKING FOR PAYMENT
// ============================================
type EventBookingGuestInput = {
  fullName: string;
  email?: string;
  phoneNumber?: string;
  age?: number;
  gender?: string;
};

type EventBookingTicketGuestInput = {
  ticketType: "MEN" | "WOMEN" | "OTHER" | "COUPLE";
  guests: EventBookingGuestInput[];
};

type CreateEventBookingPaymentInput = {
  purpose: typeof PaymentPurpose.EVENT_BOOKING;
  currency: string;
  eventId: string;
  eventDateId: string;
  tickets: TicketInput[];
  couponCode?: string;

  // NEW
  ticketGuests?: EventBookingTicketGuestInput[];
};
// ======================================================
// GENERATE UNIQUE EVENT TICKET ID
// Format: WLV-EV-48210
// ======================================================

const generateEventTicketId = async (
  tx: Prisma.TransactionClient,
  reservedIds: Set<string>,
): Promise<string> => {
  const maxAttempts = 30;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const randomNumber = randomInt(10000, 100000);

    const ticketId = `WLV-EV-${randomNumber}`;

    // Check tickets generated in the current booking

    if (reservedIds.has(ticketId)) {
      continue;
    }

    // Check existing database tickets

    const existingTicket = await tx.eventBookingTicket.findUnique({
      where: {
        ticketId,
      },
      select: {
        id: true,
      },
    });

    if (!existingTicket) {
      reservedIds.add(ticketId);

      return ticketId;
    }
  }

  throw new Error("Unable to generate unique event ticket ID");
};

export const createEventBookingForPayment = async (
  userId: string,
  data: CreateEventBookingPaymentInput,
) => {
  // ==========================================
  // STEP 1 - VALIDATE REQUIRED FIELDS
  // ==========================================

  if (!userId) {
    throw new Error("User ID is required");
  }

  if (!data.eventId) {
    throw new Error("Event ID is required");
  }

  if (!data.eventDateId) {
    throw new Error("Event date ID is required");
  }

  if (!Array.isArray(data.tickets) || !data.tickets.length) {
    throw new Error("Tickets are required");
  }

  if (data.currency !== "INR") {
    throw new Error("Only INR currency is supported");
  }

  await expireUnpaidEventBookings(data.eventDateId);

  // ==========================================
  // STEP 2 - TRANSACTION WITH RETRIES
  // ==========================================

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          // ==========================================
          // STEP 3 - VALIDATE USER
          // ==========================================

          const user = await tx.user.findUnique({
            where: {
              id: userId,
            },

            select: {
              id: true,
              full_name: true,
              email: true,
              phone_number: true,
              gender: true,
              birth_date: true,
              account_status: true,
            },
          });

          if (!user) {
            throw new Error("User not found");
          }

          if (user.account_status !== "ACTIVE") {
            throw new Error("User account is not active");
          }

          // ==========================================
          // STEP 4 - CALCULATE EVENT CHECKOUT
          // ==========================================

          const checkout = await calculateEventCheckoutWithTx(
            tx,
            data.eventId,
            data.eventDateId,
            userId,
            data.tickets,
            data.couponCode,
          );

          // ==========================================
          // STEP 5 - VALIDATE FINAL PAYMENT AMOUNT
          // ==========================================

          const totalAmount = new Prisma.Decimal(
            checkout.totalAmount,
          );

          if (totalAmount.lt(1)) {
            throw new Error("Invalid event payment amount");
          }

          // ==========================================
          // STEP 6 - GENERATE BOOKING NUMBER
          // ==========================================

          const bookingNumber =
            `EVT_${Date.now()}_${randomUUID()
              .replace(/-/g, "")
              .slice(0, 8)}`;

          // ==========================================
          // STEP 7 - PREPARE INDIVIDUAL TICKET RECORDS
          // ==========================================

          const ticketRecords:
            Prisma.EventBookingTicketCreateWithoutBookingInput[] =
              [];

          const ticketCount = checkout.ticketCount;

          if (!Number.isInteger(ticketCount) || ticketCount <= 0) {
            throw new Error("Invalid ticket count");
          }

          const totalPlatformFee = new Prisma.Decimal(
            checkout.platformFee,
          );

          const totalGstAmount = new Prisma.Decimal(
            checkout.gstAmount,
          );

          const totalCouponDiscount = new Prisma.Decimal(
            checkout.couponDiscount ?? 0,
          );

          // ==========================================
          // PREPARE INDIVIDUAL TICKETS
          // ==========================================

          const individualTickets =
            checkout.ticketBreakdown.flatMap((ticket) =>
              Array.from(
                { length: ticket.quantity },
                () => ({
                  ticketType: ticket.ticketType,

                  basePrice: new Prisma.Decimal(
                    ticket.originalUnitPrice,
                  ),

                  ticketAmount: new Prisma.Decimal(
                    ticket.unitPrice,
                  ),
                }),
              ),
            );

          if (individualTickets.length !== ticketCount) {
            throw new Error("Invalid generated ticket count");
          }

          // ==========================================
          // PREPARE GUEST DETAILS - OPTIONAL
          // ==========================================

          const guestGroups = data.ticketGuests;

          const ticketGuestRecords:
            Prisma.EventBookingGuestCreateWithoutBookingTicketInput[][] =
              [];

          // ==========================================
          // CASE 1 - GUEST DETAILS PROVIDED
          // ==========================================

          if (
            Array.isArray(guestGroups) &&
            guestGroups.length > 0
          ) {
            // ==========================================
            // TEMPORARILY DISABLED MANDATORY GUEST GROUPS
            // ==========================================

            // if (
            //   guestGroups.length !== individualTickets.length
            // ) {
            //   throw new Error(
            //     "Guest details are required for every ticket",
            //   );
            // }

            const remainingGroups = [...guestGroups];

            for (const ticket of individualTickets) {
              const groupIndex = remainingGroups.findIndex(
                (group) =>
                  group.ticketType === ticket.ticketType,
              );

              // ==========================================
              // ALLOW MISSING GUEST DETAILS
              // ==========================================

              if (groupIndex === -1) {
                // TEMPORARILY DISABLED

                // throw new Error(
                //   `Guest details missing for ${ticket.ticketType} ticket`,
                // );

                ticketGuestRecords.push([]);

                continue;
              }

              const group = remainingGroups.splice(
                groupIndex,
                1,
              )[0];

              const requiredGuestCount =
                ticket.ticketType === "COUPLE" ? 2 : 1;

              // ==========================================
              // TEMPORARILY DISABLE EXACT GUEST COUNT
              // ==========================================

              // if (
              //   !Array.isArray(group.guests) ||
              //   group.guests.length !== requiredGuestCount
              // ) {
              //   throw new Error(
              //     `${ticket.ticketType} ticket requires ${requiredGuestCount} guest(s)`,
              //   );
              // }

              // ==========================================
              // ALLOW EMPTY GUEST DETAILS
              // ==========================================

              if (
                !Array.isArray(group.guests) ||
                group.guests.length === 0
              ) {
                ticketGuestRecords.push([]);

                continue;
              }

              // ==========================================
              // PREVENT EXCESS GUESTS
              // ==========================================

              if (
                group.guests.length > requiredGuestCount
              ) {
                throw new Error(
                  `${ticket.ticketType} ticket allows maximum ${requiredGuestCount} guest(s)`,
                );
              }

              // ==========================================
              // VALIDATE PROVIDED GUEST DETAILS
              // ==========================================

              const guests = group.guests.map(
                (guest, guestIndex) => {
                  const fullName = guest.fullName?.trim();

                  if (
                    !fullName ||
                    fullName.length > 150
                  ) {
                    throw new Error(
                      "Valid guest full name is required",
                    );
                  }

                  if (
                    guest.age !== undefined &&
                    (
                      !Number.isInteger(guest.age) ||
                      guest.age < 18 ||
                      guest.age > 120
                    )
                  ) {
                    throw new Error("Invalid guest age");
                  }

                  return {
                    fullName,

                    email:
                      guest.email?.trim() || null,

                    phoneNumber:
                      guest.phoneNumber?.trim() || null,

                    age:
                      guest.age ?? null,

                    gender:
                      guest.gender?.trim() || null,

                    isPrimaryGuest:
                      guestIndex === 0,

                    isNoShow: false,
                  };
                },
              );

              ticketGuestRecords.push(guests);
            }

            // ==========================================
            // PREVENT UNMATCHED GUEST GROUPS
            // ==========================================

            if (remainingGroups.length > 0) {
              throw new Error(
                "Provided guest groups do not match selected tickets",
              );
            }
          } else {
            // ==========================================
            // CASE 2 - GUEST DETAILS NOT PROVIDED
            // ==========================================

            // TEMPORARILY DISABLED

            // if (
            //   individualTickets.length !== 1 ||
            //   individualTickets[0].ticketType === "COUPLE"
            // ) {
            //   throw new Error(
            //     "Guest details are required for multiple or couple tickets",
            //   );
            // }

            // ==========================================
            // INITIALIZE EMPTY GUEST RECORDS
            // ==========================================

            for (
              let index = 0;
              index < individualTickets.length;
              index++
            ) {
              ticketGuestRecords.push([]);
            }

            const fullName = user.full_name?.trim();

            // ==========================================
            // TEMPORARILY DISABLE PROFILE NAME VALIDATION
            // ==========================================

            // if (!fullName) {
            //   throw new Error(
            //     "Please complete your profile name",
            //   );
            // }

            // ==========================================
            // SINGLE INDIVIDUAL TICKET
            // USE USER PROFILE IF AVAILABLE
            // ==========================================

            if (
              fullName &&
              individualTickets.length === 1 &&
              individualTickets[0].ticketType !== "COUPLE"
            ) {
              let age: number | null = null;

              if (user.birth_date) {
                const today = new Date();

                const birthDate = new Date(
                  user.birth_date,
                );

                if (
                  !Number.isNaN(birthDate.getTime()) &&
                  birthDate <= today
                ) {
                  age =
                    today.getFullYear() -
                    birthDate.getFullYear();

                  const monthDifference =
                    today.getMonth() -
                    birthDate.getMonth();

                  if (
                    monthDifference < 0 ||
                    (
                      monthDifference === 0 &&
                      today.getDate() < birthDate.getDate()
                    )
                  ) {
                    age--;
                  }
                }
              }

              // ==========================================
              // CREATE GUEST FROM USER PROFILE
              // ==========================================

              ticketGuestRecords[0] = [
                {
                  user: {
                    connect: {
                      id: user.id,
                    },
                  },

                  fullName,

                  email:
                    user.email ?? null,

                  phoneNumber:
                    user.phone_number ?? null,

                  age,

                  gender:
                    user.gender
                      ? String(user.gender)
                      : null,

                  isPrimaryGuest: true,

                  isNoShow: false,
                },
              ];
            }
          }

          // ==========================================
          // ALLOCATE AMOUNTS WITHOUT LOSING PAISE
          // ==========================================

          const allocateAmount = (
            amount: Prisma.Decimal,
            weights: Prisma.Decimal[],
          ) => {
            const paise = amount.mul(100).toNumber();

            if (
              !Number.isSafeInteger(paise) ||
              paise < 0
            ) {
              throw new Error(
                "Invalid allocation amount",
              );
            }

            const totalWeight = weights.reduce(
              (sum, weight) => sum.plus(weight),
              new Prisma.Decimal(0),
            );

            if (
              totalWeight.isZero() &&
              paise > 0
            ) {
              throw new Error(
                "Invalid allocation weights",
              );
            }

            let cumulativeWeight =
              new Prisma.Decimal(0);

            let allocatedPaise = 0;

            return weights.map((weight, index) => {
              cumulativeWeight =
                cumulativeWeight.plus(weight);

              const targetPaise =
                index === weights.length - 1
                  ? paise
                  : totalWeight.isZero()
                    ? 0
                    : new Prisma.Decimal(paise)
                        .mul(cumulativeWeight)
                        .div(totalWeight)
                        .floor()
                        .toNumber();

              const currentPaise =
                targetPaise - allocatedPaise;

              allocatedPaise = targetPaise;

              return new Prisma.Decimal(
                currentPaise,
              ).div(100);
            });
          };

          // ==========================================
          // DISTRIBUTE PLATFORM FEE
          // ==========================================

          const platformFees = allocateAmount(
            totalPlatformFee,
            individualTickets.map(
              () => new Prisma.Decimal(1),
            ),
          );

          // ==========================================
          // DISTRIBUTE GST PROPORTIONALLY
          // ==========================================

          const gstAmounts = allocateAmount(
            totalGstAmount,
            individualTickets.map((ticket, index) =>
              ticket.ticketAmount.plus(
                platformFees[index],
              ),
            ),
          );

          // ==========================================
          // DISTRIBUTE COUPON DISCOUNT
          // ==========================================

          const couponDiscounts = allocateAmount(
            totalCouponDiscount,
            individualTickets.map((ticket, index) =>
              ticket.ticketAmount
                .plus(platformFees[index])
                .plus(gstAmounts[index]),
            ),
          );

          // ==========================================
          // CREATE INDIVIDUAL TICKET RECORDS
          // ==========================================

          const reservedTicketIds = new Set<string>();

          for (
            let index = 0;
            index < individualTickets.length;
            index++
          ) {
            const ticket = individualTickets[index];

            const basePrice = ticket.basePrice;

            const ticketAmount = ticket.ticketAmount;

            const discountAmount =
              basePrice.minus(ticketAmount);

            const platformFee =
              platformFees[index];

            const gstAmount =
              gstAmounts[index];

            const ticketTotalAmount = ticketAmount
              .plus(platformFee)
              .plus(gstAmount)
              .minus(couponDiscounts[index]);

            if (
              discountAmount.lt(0) ||
              ticketTotalAmount.lt(0)
            ) {
              throw new Error(
                "Invalid individual ticket pricing",
              );
            }

            ticketRecords.push({
              ticketId: await generateEventTicketId(
                tx,
                reservedTicketIds,
              ),

              ticketType: ticket.ticketType,

              // ==========================================
              // PRICING
              // ==========================================

              basePrice,

              discountAmount,

              ticketAmount,

              platformFee,

              gstAmount,

              totalAmount: ticketTotalAmount,

              // ==========================================
              // GUEST COUNT
              // ==========================================

              guestCount:
                ticket.ticketType === "COUPLE" ? 2 : 1,

              // ==========================================
              // CREATE OPTIONAL GUEST RECORDS
              // ==========================================

              guests: {
                create:
                  ticketGuestRecords[index] ?? [],
              },

              // ==========================================
              // STATUS
              // ==========================================

              status: "PENDING",

              // ==========================================
              // QR GENERATED AFTER PAYMENT
              // ==========================================

              qrCodeUrl: null,

              qrTokenHash: null,

              // ==========================================
              // LIFECYCLE
              // ==========================================

              issuedAt: null,

              cancelledAt: null,

              checkedInAt: null,

              checkedOutAt: null,

              // ==========================================
              // CANCELLATION
              // ==========================================

              cancellationReason: null,

              cancelledById: null,

              cancelledByType: null,

              // ==========================================
              // REFUND
              // ==========================================

              refundedAmount: new Prisma.Decimal(0),
            });
          }

          // ==========================================
          // VALIDATE FINAL TICKET AMOUNT
          // ==========================================

          const calculatedTicketTotal =
            ticketRecords.reduce(
              (sum, ticket) =>
                sum.plus(
                  new Prisma.Decimal(
                    ticket.totalAmount?.toString() ?? "0",
                  ),
                ),
              new Prisma.Decimal(0),
            );

          if (
            !calculatedTicketTotal.equals(totalAmount)
          ) {
            throw new Error(
              "Individual ticket totals do not match booking total",
            );
          }

          // ==========================================
          // STEP 8 - CREATE EVENT BOOKING
          // ==========================================

          const booking = await tx.eventBooking.create({
            data: {
              userId,

              eventId: checkout.eventId,

              eventDateId: checkout.eventDateId,

              bookingNumber,

              ticketCount: checkout.ticketCount,

              ticketAmount: new Prisma.Decimal(
                checkout.ticketAmount,
              ),

              discountAmount: new Prisma.Decimal(
                checkout.discountAmount,
              ),

              platformFee: new Prisma.Decimal(
                checkout.platformFee,
              ),

              gstAmount: new Prisma.Decimal(
                checkout.gstAmount,
              ),

              couponCode: checkout.couponCode,

              totalAmount,

              paidAmount: new Prisma.Decimal(0),

              status:
                EventBookingStatus.PAYMENT_PENDING,

              paymentStatus:
                EventBookingPaymentStatus.UNPAID,

              expiresAt: new Date(Date.now() + eventPaymentWindowMs),
              confirmedAt: null,

              // ==========================================
              // CREATE ALL TICKET RECORDS
              // ==========================================

              tickets: {
                create: ticketRecords,
              },
            },

            include: {
              tickets: {
                include: {
                  guests: true,
                },
              },
            },
          });

          // ==========================================
          // STEP 9 - RETURN BOOKING AND CHECKOUT
          // ==========================================

          return {
            booking,

            amount: totalAmount.toNumber(),

            checkout,
          };
        },

        // ==========================================
        // TRANSACTION CONFIGURATION
        // ==========================================

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,

          maxWait: 5000,

          timeout: 30000,
        },
      );
    } catch (error) {
      // ==========================================
      // RETRY TRANSACTION CONFLICTS
      // AND TICKET ID COLLISIONS
      // ==========================================

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (
          error.code === "P2034" ||
          (
            error.code === "P2002" &&
            (
              Array.isArray(error.meta?.target)
                ? error.meta.target.includes("ticketId")
                : typeof error.meta?.target === "string" &&
                  /(?:^|_)ticketId(?:_|$)/.test(
                    error.meta.target,
                  )
            )
          )
        ) &&
        attempt < 2
      ) {
        continue;
      }

      throw error;
    }
  }

  throw new Error(
    "Event booking transaction retry exhausted",
  );
};

// export const createEventBookingForPayment = async (
//   userId: string,
//   data: CreateEventBookingPaymentInput,
// ) => {
//   // ==========================================
//   // STEP 1 - VALIDATE REQUIRED FIELDS
//   // ==========================================

//   if (!userId) {
//     throw new Error("User ID is required");
//   }

//   if (!data.eventId) {
//     throw new Error("Event ID is required");
//   }

//   if (!data.eventDateId) {
//     throw new Error("Event date ID is required");
//   }

//   if (!Array.isArray(data.tickets) || !data.tickets.length) {
//     throw new Error("Tickets are required");
//   }

//   if (data.currency !== "INR") {
//     throw new Error("Only INR currency is supported");
//   }

//   // ==========================================
//   // STEP 2 - TRANSACTION WITH RETRIES
//   // ==========================================

//   for (let attempt = 0; attempt < 3; attempt++) {
//     try {
//       return await prisma.$transaction(
//         async (tx) => {
//           // ==========================================
//           // STEP 3 - VALIDATE USER
//           // ==========================================

//           const user = await tx.user.findUnique({
//             where: {
//               id: userId,
//             },

//             select: {
//               id: true,
//               full_name: true,
//               email: true,
//               phone_number: true,
//               gender: true,
//               birth_date: true,
//               account_status: true,
//             },
//           });

//           if (!user) {
//             throw new Error("User not found");
//           }

//           if (user.account_status !== "ACTIVE") {
//             throw new Error("User account is not active");
//           }

//           // ==========================================
//           // STEP 4 - CALCULATE EVENT CHECKOUT
//           // ==========================================
//           // Common checkout service handles:
//           // SINGLE_DAY
//           // MULTI_DAY GROUP_TRIP
//           // MULTI_DAY COUPLES_TRIP
//           // Reactivated events
//           // Event date validation
//           // Ticket capacity
//           // Maximum tickets per person
//           // Discounts
//           // Platform fee
//           // GST
//           // Coupon discount
//           // ==========================================

//           const checkout = await calculateEventCheckoutWithTx(
//             tx,
//             data.eventId,
//             data.eventDateId,
//             userId,
//             data.tickets,
//             data.couponCode,
//           );

//           // ==========================================
//           // STEP 5 - VALIDATE FINAL PAYMENT AMOUNT
//           // ==========================================

//           const totalAmount = new Prisma.Decimal(checkout.totalAmount);

//           if (totalAmount.lt(1)) {
//             throw new Error("Invalid event payment amount");
//           }

//           // ==========================================
//           // STEP 6 - GENERATE BOOKING NUMBER
//           // ==========================================

//           const bookingNumber = `EVT_${Date.now()}_${randomUUID()
//             .replace(/-/g, "")
//             .slice(0, 8)}`;

//           // ==========================================
//           // STEP 7 - PREPARE INDIVIDUAL TICKET RECORDS
//           // ==========================================

//           const ticketRecords: Prisma.EventBookingTicketCreateWithoutBookingInput[] =
//             [];

//           const ticketCount = checkout.ticketCount;

//           if (!Number.isInteger(ticketCount) || ticketCount <= 0) {
//             throw new Error("Invalid ticket count");
//           }

//           const totalPlatformFee = new Prisma.Decimal(checkout.platformFee);

//           const totalGstAmount = new Prisma.Decimal(checkout.gstAmount);

//           const totalCouponDiscount = new Prisma.Decimal(
//             checkout.couponDiscount ?? 0,
//           );

//           // Prepare individual tickets
//           const individualTickets = checkout.ticketBreakdown.flatMap((ticket) =>
//             Array.from({ length: ticket.quantity }, () => ({
//               ticketType: ticket.ticketType,

//               basePrice: new Prisma.Decimal(ticket.originalUnitPrice),

//               ticketAmount: new Prisma.Decimal(ticket.unitPrice),
//             })),
//           );

//           if (individualTickets.length !== ticketCount) {
//             throw new Error("Invalid generated ticket count");
//           }
//           // ==========================================
//           // PREPARE GUEST DETAILS
//           // ==========================================

//           const guestGroups = data.ticketGuests;

//           const ticketGuestRecords: Prisma.EventBookingGuestCreateWithoutBookingTicketInput[][] =
//             [];

//           if (guestGroups !== undefined) {
//             // Validate guest groups against ticket count

//             if (
//               !Array.isArray(guestGroups) ||
//               guestGroups.length !== individualTickets.length
//             ) {
//               throw new Error("Guest details are required for every ticket");
//             }

//             const remainingGroups = [...guestGroups];

//             for (const ticket of individualTickets) {
//               const groupIndex = remainingGroups.findIndex(
//                 (group) => group.ticketType === ticket.ticketType,
//               );

//               if (groupIndex === -1) {
//                 throw new Error(
//                   `Guest details missing for ${ticket.ticketType} ticket`,
//                 );
//               }

//               const group = remainingGroups.splice(groupIndex, 1)[0];

//               const requiredGuestCount = ticket.ticketType === "COUPLE" ? 2 : 1;

//               if (
//                 !Array.isArray(group.guests) ||
//                 group.guests.length !== requiredGuestCount
//               ) {
//                 throw new Error(
//                   `${ticket.ticketType} ticket requires ${requiredGuestCount} guest(s)`,
//                 );
//               }

//               const guests = group.guests.map((guest, guestIndex) => {
//                 const fullName = guest.fullName?.trim();

//                 if (!fullName || fullName.length > 150) {
//                   throw new Error("Valid guest full name is required");
//                 }

//                 if (
//                   guest.age !== undefined &&
//                   (!Number.isInteger(guest.age) ||
//                     guest.age < 18 ||
//                     guest.age > 120)
//                 ) {
//                   throw new Error("Invalid guest age");
//                 }

//                 return {
//                   fullName,

//                   email: guest.email?.trim() || null,

//                   phoneNumber: guest.phoneNumber?.trim() || null,

//                   age: guest.age ?? null,

//                   gender: guest.gender?.trim() || null,

//                   isPrimaryGuest: guestIndex === 0,

//                   isNoShow: false,
//                 };
//               });

//               ticketGuestRecords.push(guests);
//             }
//           } else {
//             // ==========================================
//             // SINGLE TICKET - USE BOOKING USER DETAILS
//             // ==========================================

//             if (
//               individualTickets.length !== 1 ||
//               individualTickets[0].ticketType === "COUPLE"
//             ) {
//               throw new Error(
//                 "Guest details are required for multiple or couple tickets",
//               );
//             }

//             const fullName = user.full_name?.trim();

//             if (!fullName) {
//               throw new Error("Please complete your profile name");
//             }

//             let age: number | null = null;

//             if (user.birth_date) {
//               const today = new Date();
//               const birthDate = new Date(user.birth_date);

//               if (!Number.isNaN(birthDate.getTime()) && birthDate <= today) {
//                 age = today.getFullYear() - birthDate.getFullYear();

//                 const monthDifference = today.getMonth() - birthDate.getMonth();

//                 if (
//                   monthDifference < 0 ||
//                   (monthDifference === 0 &&
//                     today.getDate() < birthDate.getDate())
//                 ) {
//                   age--;
//                 }
//               }
//             }

//             ticketGuestRecords.push([
//               {
//                 user: {
//                   connect: {
//                     id: user.id,
//                   },
//                 },

//                 fullName,

//                 email: user.email ?? null,

//                 phoneNumber: user.phone_number ?? null,

//                 age,

//                 gender: user.gender ? String(user.gender) : null,

//                 isPrimaryGuest: true,

//                 isNoShow: false,
//               },
//             ]);
//           }
//           // Allocate amounts without losing paise
//           const allocateAmount = (
//             amount: Prisma.Decimal,
//             weights: Prisma.Decimal[],
//           ) => {
//             const paise = amount.mul(100).toNumber();

//             if (!Number.isSafeInteger(paise) || paise < 0) {
//               throw new Error("Invalid allocation amount");
//             }

//             const totalWeight = weights.reduce(
//               (sum, weight) => sum.plus(weight),
//               new Prisma.Decimal(0),
//             );

//             if (totalWeight.isZero() && paise > 0) {
//               throw new Error("Invalid allocation weights");
//             }

//             let cumulativeWeight = new Prisma.Decimal(0);
//             let allocatedPaise = 0;

//             return weights.map((weight, index) => {
//               cumulativeWeight = cumulativeWeight.plus(weight);

//               const targetPaise =
//                 index === weights.length - 1
//                   ? paise
//                   : totalWeight.isZero()
//                     ? 0
//                     : new Prisma.Decimal(paise)
//                         .mul(cumulativeWeight)
//                         .div(totalWeight)
//                         .floor()
//                         .toNumber();

//               const currentPaise = targetPaise - allocatedPaise;

//               allocatedPaise = targetPaise;

//               return new Prisma.Decimal(currentPaise).div(100);
//             });
//           };

//           // Distribute platform fee
//           const platformFees = allocateAmount(
//             totalPlatformFee,
//             individualTickets.map(() => new Prisma.Decimal(1)),
//           );

//           // Distribute GST proportionally
//           const gstAmounts = allocateAmount(
//             totalGstAmount,
//             individualTickets.map((ticket, index) =>
//               ticket.ticketAmount.plus(platformFees[index]),
//             ),
//           );

//           // Distribute coupon discount proportionally
//           const couponDiscounts = allocateAmount(
//             totalCouponDiscount,
//             individualTickets.map((ticket, index) =>
//               ticket.ticketAmount
//                 .plus(platformFees[index])
//                 .plus(gstAmounts[index]),
//             ),
//           );

//           // Create ticket records
//           const reservedTicketIds = new Set<string>();
//           for (let index = 0; index < individualTickets.length; index++) {
//             const ticket = individualTickets[index];

//             const basePrice = ticket.basePrice;

//             const ticketAmount = ticket.ticketAmount;

//             const discountAmount = basePrice.minus(ticketAmount);

//             const platformFee = platformFees[index];

//             const gstAmount = gstAmounts[index];

//             const ticketTotalAmount = ticketAmount
//               .plus(platformFee)
//               .plus(gstAmount)
//               .minus(couponDiscounts[index]);

//             if (discountAmount.lt(0) || ticketTotalAmount.lt(0)) {
//               throw new Error("Invalid individual ticket pricing");
//             }
//             ticketRecords.push({
//               ticketId: await generateEventTicketId(tx, reservedTicketIds),

//               ticketType: ticket.ticketType,

//               // ==========================================
//               // PRICING
//               // ==========================================

//               basePrice,

//               discountAmount,

//               ticketAmount,

//               platformFee,

//               gstAmount,

//               totalAmount: ticketTotalAmount,

//               // ==========================================
//               // GUEST COUNT
//               // ==========================================

//               guestCount: ticket.ticketType === "COUPLE" ? 2 : 1,

//               // ==========================================
//               // NEW - CREATE GUEST RECORDS
//               // ==========================================

//               guests: {
//                 create: ticketGuestRecords[index],
//               },

//               // ==========================================
//               // STATUS
//               // ==========================================

//               status: "PENDING",

//               // ==========================================
//               // QR GENERATED AFTER PAYMENT
//               // ==========================================

//               qrCodeUrl: null,

//               qrTokenHash: null,

//               // ==========================================
//               // LIFECYCLE
//               // ==========================================

//               issuedAt: null,

//               cancelledAt: null,

//               checkedInAt: null,

//               checkedOutAt: null,

//               // ==========================================
//               // CANCELLATION
//               // ==========================================

//               cancellationReason: null,

//               cancelledById: null,

//               cancelledByType: null,

//               // ==========================================
//               // REFUND
//               // ==========================================

//               refundedAmount: new Prisma.Decimal(0),
//             });
//           }

//           // Validate final ticket amount
//           const calculatedTicketTotal = ticketRecords.reduce(
//             (sum, ticket) =>
//               sum.plus(
//                 new Prisma.Decimal(ticket.totalAmount?.toString() ?? "0"),
//               ),
//             new Prisma.Decimal(0),
//           );

//           if (!calculatedTicketTotal.equals(totalAmount)) {
//             throw new Error(
//               "Individual ticket totals do not match booking total",
//             );
//           }

//           // ==========================================
//           // STEP 8 - CREATE EVENT BOOKING
//           // ==========================================

//           const booking = await tx.eventBooking.create({
//             data: {
//               userId,

//               eventId: checkout.eventId,

//               eventDateId: checkout.eventDateId,

//               bookingNumber,

//               ticketCount: checkout.ticketCount,

//               ticketAmount: new Prisma.Decimal(checkout.ticketAmount),

//               discountAmount: new Prisma.Decimal(checkout.discountAmount),

//               platformFee: new Prisma.Decimal(checkout.platformFee),

//               gstAmount: new Prisma.Decimal(checkout.gstAmount),

//               couponCode: checkout.couponCode,

//               totalAmount,
//               paidAmount: new Prisma.Decimal(0),

//               status: EventBookingStatus.PAYMENT_PENDING,

//               paymentStatus: EventBookingPaymentStatus.UNPAID,

//               confirmedAt: null,

//               // ======================================
//               // CREATE ALL TICKET RECORDS
//               // ======================================

//               tickets: {
//                 create: ticketRecords,
//               },
//             },

//             include: {
//               tickets: {
//                 include: {
//                   guests: true,
//                 },
//               },
//             },
//           });

//           // ==========================================
//           // STEP 9 - RETURN BOOKING AND CHECKOUT
//           // ==========================================

//           return {
//             booking,

//             amount: totalAmount.toNumber(),

//             checkout,
//           };
//         },

//         {
//           isolationLevel: Prisma.TransactionIsolationLevel.Serializable,

//           maxWait: 5000,

//           timeout: 30000,
//         },
//       );
//     } catch (error) {
//       // Retry concurrent transaction conflicts and ticket ID collisions

//       if (
//         error instanceof Prisma.PrismaClientKnownRequestError &&
//         (error.code === "P2034" ||
//           (error.code === "P2002" &&
//             (Array.isArray(error.meta?.target)
//               ? error.meta.target.includes("ticketId")
//               : typeof error.meta?.target === "string" &&
//                 /(?:^|_)ticketId(?:_|$)/.test(error.meta.target)))) &&
//         attempt < 2
//       ) {
//         continue;
//       }

//       throw error;
//     }
//   }

//   throw new Error("Event booking transaction retry exhausted");
// };

// ============================================
// CREATE PAYMENT ORDER
// ============================================
// EXISTING LOGIC - UNCHANGED
// ============================================

export const createPaymentOrderService = async (
  userId: string,
  data: CreatePaymentsOrderDTO,
) => {
  if (!userId) {
    throw new Error("User ID is required");
  }

  let amount = 0;

  let referenceId: string | undefined = data.referenceId;

  let eventBooking: any | null = null;

  // =========================================
  // EVENT BOOKING
  // =========================================

  if (data.purpose === PaymentPurpose.EVENT_BOOKING) {
    if (!data.eventId) {
      throw new Error("Event ID is required");
    }

    if (!data.eventDateId) {
      throw new Error("Event date ID is required");
    }

    if (!data.tickets || data.tickets.length === 0) {
      throw new Error("Tickets are required");
    }

    const eventResult = await createEventBookingForPayment(userId, {
      purpose: PaymentPurpose.EVENT_BOOKING,

      currency: data.currency || "INR",

      eventId: data.eventId,

      eventDateId: data.eventDateId,

      tickets: data.tickets,

      couponCode: data.couponCode,
    });

    amount = eventResult.amount;

    eventBooking = eventResult.booking;

    referenceId = eventResult.booking.id;
  } else {
    amount = Number(data.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Invalid payment amount");
    }
  }

  const amountInPaise = convertToPaise(amount);

  if (amountInPaise <= 0) {
    throw new Error("Invalid payment amount");
  }

  const receipt = `receipt_${Date.now()}_${userId.slice(0, 8)}`;

  // =========================================
  // RAZORPAY ORDER
  // =========================================

  const razorpayOrder = await razorpay.orders.create({
    amount: amountInPaise,

    currency: data.currency || "INR",

    receipt,

    notes: {
      userId,

      purpose: data.purpose,

      referenceId: referenceId || "",

      eventBookingId: eventBooking?.id || "",

      eventId: data.eventId || "",

      packagePriceId: data.packagePriceId || "",
    },
  });

  // =========================================
  // PAYMENT
  // =========================================

  const payment = await prisma.payment.create({
    data: {
      userId,

      amount,

      currency: data.currency || "INR",

      // While pending:
      // payment_id = Razorpay order id
      payment_id: razorpayOrder.id,

      status: PaymentStatus.PENDING,

      purpose: data.purpose,

      // EVENT_BOOKING:
      // referenceId = booking.id
      referenceId,

      packagePriceId: data.packagePriceId,

      gatewayResponse: razorpayOrder as any,
    },
  });

  return {
    paymentId: payment.id,

    razorpayOrderId: razorpayOrder.id,

    razorpayKeyId: process.env.RAZORPAY_KEY_ID,

    amount: razorpayOrder.amount,

    amountInRupees: convertFromPaise(Number(razorpayOrder.amount)),

    currency: razorpayOrder.currency,

    status: razorpayOrder.status,

    eventBooking: eventBooking
      ? {
          id: eventBooking.id,

          bookingNumber: eventBooking.bookingNumber,

          ticketCount: eventBooking.ticketCount,

          // ✅ NEW RESPONSE FIELDS
          ticketAmount: Number(eventBooking.ticketAmount),

          discountAmount: Number(eventBooking.discountAmount),

          platformFee: Number(eventBooking.platformFee),

          gstAmount: Number(eventBooking.gstAmount),

          totalAmount: Number(eventBooking.totalAmount),

          status: eventBooking.status,

          tickets: eventBooking.tickets,
        }
      : null,
  };
};

// ============================================
// VERIFY PAYMENT
// ============================================
// EXISTING LOGIC - UNCHANGED
// ============================================

const expiredPaymentResponse = {
  success: false,
  code: "BOOKING_EXPIRED",
  message: "Payment received after the booking expired. No tickets were issued. Refund review requested.",
};

export const verifyPaymentService = async (
  userId: string,
  data: VerifyPaymentsDTO,
) => {
  if (!userId) {
    throw new Error("User ID is required");
  }

  // =========================================
  // 1. FIND PAYMENT
  // =========================================

  const payment = await prisma.payment.findFirst({
    where: {
      userId,

      OR: [
        {
          payment_id: data.razorpay_order_id,
        },

        {
          transactionId: data.razorpay_order_id,
        },
      ],
    },
  });

  if (!payment) {
    throw new Error("Payment order not found");
  }

  // =========================================
  // 2. IDEMPOTENCY
  // =========================================

  if (payment.status === PaymentStatus.COMPLETED) {
    if (payment.purpose === "EVENT_BOOKING" && await prisma.eventBooking.findFirst({
      where: { userId, paymentId: payment.id, status: "EXPIRED" },
      select: { id: true },
    })) return expiredPaymentResponse;
    return {
      success: true,

      message: "Payment already verified",

      payment,

      eventBooking: null,
    };
  }

  // =========================================
  // 3. GET SERVER-SIDE ORDER ID
  // =========================================

  const storedOrderId = payment.transactionId || payment.payment_id;

  if (!storedOrderId) {
    throw new Error("Razorpay order ID not found");
  }

  // =========================================
  // 4. ORDER ID CHECK
  // =========================================

  if (storedOrderId !== data.razorpay_order_id) {
    throw new Error("Razorpay order ID mismatch");
  }

  // =========================================
  // 5. VERIFY SIGNATURE
  // =========================================

  const isValid = verifyRazorpaySignature(
    storedOrderId,
    data.razorpay_payment_id,
    data.razorpay_signature,
  );

  if (!isValid) {
    throw new Error("Invalid Razorpay payment signature");
  }

  // =========================================
  // 6. COMPLETE PAYMENT + FULFIL
  // =========================================

  const result = await prisma.$transaction(
    async (tx) => {
      // =====================================
      // RE-FETCH INSIDE TRANSACTION
      // =====================================

      const currentPayment = await tx.payment.findUnique({
        where: {
          id: payment.id,
        },
      });

      if (!currentPayment) {
        throw new Error("Payment not found");
      }

      // =====================================
      // IDEMPOTENCY INSIDE TRANSACTION
      // =====================================

      if (currentPayment.status === PaymentStatus.COMPLETED) {
        return {
          payment: currentPayment,

          eventBooking: null,

          alreadyProcessed: true,
        };
      }

      // =====================================
      // UPDATE PAYMENT
      // =====================================

      const updatedPayment = await tx.payment.update({
        where: {
          id: currentPayment.id,
        },

        data: {
          // Razorpay payment ID
          payment_id: data.razorpay_payment_id,

          // Razorpay order ID
          transactionId: storedOrderId,

          status: PaymentStatus.COMPLETED,

          paidAt: new Date(),

          gatewayResponse: {
            razorpay_order_id: storedOrderId,

            razorpay_payment_id: data.razorpay_payment_id,

            razorpay_signature: data.razorpay_signature,
          },
        },
      });

      let eventBooking = null;

      // =====================================
      // EVENT BOOKING
      // =====================================

      if (updatedPayment.purpose === PaymentPurpose.EVENT_BOOKING) {
        if (!updatedPayment.referenceId) {
          throw new Error("Event booking referenceId missing");
        }

        eventBooking = await confirmsEventBooking(tx, updatedPayment);
      }

      return {
        payment: updatedPayment,

        eventBooking,

        alreadyProcessed: false,
      };
    },
    {
      maxWait: 10000,

      timeout: 30000,

      isolationLevel: "Serializable",
    },
  );

  // =========================================
  // 7. RESPONSE
  // =========================================

  if (result.eventBooking?.status === "EXPIRED") return expiredPaymentResponse;
  return {
    success: true,

    message: result.alreadyProcessed
      ? "Payment already verified"
      : "Payment verified successfully",

    payment: result.payment,

    eventBooking: result.eventBooking,
  };
};

// ============================================
// RAZORPAY WEBHOOK
// ============================================
// EXISTING LOGIC - UNCHANGED
// ============================================

export const handleRazorpayWebhookService = async (
  rawBody: string | Buffer,

  signature: string,
) => {
  const isValid = verifyRazorpayWebhookSignature(rawBody, signature);

  if (!isValid) {
    throw new Error("Invalid Razorpay webhook signature");
  }

  const webhook = JSON.parse(
    Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody,
  ) as RazorpayWebhookPayload;

  switch (webhook.event) {
    // ========================================
    // PAYMENT CAPTURED
    // ========================================

    case "payment.captured": {
      const paymentEntity = webhook.payload.payment?.entity;

      if (!paymentEntity) {
        return {
          success: true,
        };
      }

      const payment = await prisma.payment.findFirst({
        where: {
          OR: [
            {
              payment_id: paymentEntity.order_id,
            },

            {
              transactionId: paymentEntity.order_id,
            },
          ],
        },
      });

      if (!payment) {
        console.warn(
          "Payment not found for Razorpay order:",
          paymentEntity.order_id,
        );

        return {
          success: true,
        };
      }

      if (payment.purpose === PaymentPurpose.WALLET) {
        // Load lazily because the Razorpay service also imports booking helpers here.
        const { finalizeRazorpayPayment } = await import("./razorpayPayment/razorpay.service");
        const result = await finalizeRazorpayPayment(paymentEntity.order_id, paymentEntity.id);
        return { success: true, alreadyProcessed: result.alreadyProcessed };
      }

      if (payment.status === PaymentStatus.COMPLETED) {
        return {
          success: true,

          alreadyProcessed: true,
        };
      }

      await prisma.$transaction(
        async (tx) => {
          const currentPayment = await tx.payment.findUnique({
            where: {
              id: payment.id,
            },
          });

          if (!currentPayment) {
            throw new Error("Payment not found");
          }

          if (currentPayment.status === PaymentStatus.COMPLETED) {
            return;
          }

          const updatedPayment = await tx.payment.update({
            where: {
              id: payment.id,
            },

            data: {
              payment_id: paymentEntity.id,

              transactionId: paymentEntity.order_id,

              status: PaymentStatus.COMPLETED,

              paidAt: new Date(),

              gatewayResponse: JSON.parse(JSON.stringify(webhook)),
            },
          });

          // ===============================
          // EVENT BOOKING
          // ===============================

          if (updatedPayment.purpose === PaymentPurpose.EVENT_BOOKING) {
            await confirmsEventBooking(tx, updatedPayment);
          }
        },

        {
          maxWait: 10000,

          timeout: 30000,

          isolationLevel: "Serializable",
        },
      );

      break;
    }

    // ========================================
    // PAYMENT FAILED
    // ========================================

    case "payment.failed": {
      const paymentEntity = webhook.payload.payment?.entity;

      if (!paymentEntity) {
        return;
      }

      const payment = await prisma.payment.findFirst({
        where: {
          OR: [
            {
              payment_id: paymentEntity.order_id,
            },

            {
              transactionId: paymentEntity.order_id,
            },
          ],
        },
      });

      if (!payment) {
        return;
      }

      await prisma.$transaction(async (tx) => {
        const failedPayment = await tx.payment.updateMany({
          where: {
            id: payment.id,
            status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
          },
          data: {
            status: PaymentStatus.FAILED,
            gatewayResponse: JSON.parse(JSON.stringify(webhook)),
          },
        });

        if (
          failedPayment.count === 0 ||
          payment.purpose !== PaymentPurpose.EVENT_BOOKING ||
          !payment.referenceId
        ) {
          return;
        }

        await tx.eventBooking.updateMany({
          where: {
            id: payment.referenceId,
            userId: payment.userId,
            OR: [{ paymentId: null }, { paymentId: payment.id }],
            status: {
              in: [
                EventBookingStatus.PENDING,
                EventBookingStatus.PAYMENT_PENDING,
              ],
            },
            paymentStatus: {
              in: [
                EventBookingPaymentStatus.UNPAID,
                EventBookingPaymentStatus.PROCESSING,
                EventBookingPaymentStatus.FAILED,
              ],
            },
          },
          data: {
            status: EventBookingStatus.CANCELLED,
            paymentStatus: EventBookingPaymentStatus.FAILED,
            cancelledAt: new Date(),
          },
        });
      });

      break;
    }

    case "order.paid": {
      console.log(
        "Razorpay order paid:",

        webhook.payload.order?.entity.id,
      );

      break;
    }

    default: {
    }
  }

  return {
    success: true,
  };
};
