import { EventPriceType, Prisma } from "@prisma/client";
import { UserEventBudgetFilter, UserEventGender, UserEventWhenFilter } from "./userEvent.types";

export const getWeekendEndDate = (
  now: Date = new Date(),
): Date => {
  // IST offset: UTC + 5:30
  const IST_OFFSET = 330 * 60 * 1000;

  const istNow = new Date(
    now.getTime() + IST_OFFSET,
  );

  // Sunday = 0, Saturday = 6
  const currentDay = istNow.getUTCDay();

  const daysUntilSaturday =
    (6 - currentDay + 7) % 7;

  const weekendEnd = new Date(istNow);

  // Next Sunday at 00:00:00 IST
  // Exclusive upper boundary
  weekendEnd.setUTCDate(
    istNow.getUTCDate() + daysUntilSaturday + 1,
  );

  weekendEnd.setUTCHours(0, 0, 0, 0);

  // Convert IST boundary back to UTC
  return new Date(
    weekendEnd.getTime() - IST_OFFSET,
  );
};

// ==========================================
// PRICE TYPES
// ==========================================

type PriceValue =
  | Prisma.Decimal
  | number
  | null
  | undefined;

type EventPriceInput = {
  priceType: EventPriceType | null;

  // CAPACITY

  menCapacity: number | null;
  womenCapacity: number | null;
  otherCapacity: number | null;
  coupleCapacity: number | null;

  // ENTRY PRICE

  menEntryPrice: PriceValue;
  womenEntryPrice: PriceValue;
  otherEntryPrice: PriceValue;
  coupleEntryPrice: PriceValue;

  // DISCOUNTED PRICE

  menDiscountedPrice: PriceValue;
  womenDiscountedPrice: PriceValue;
  otherDiscountedPrice: PriceValue;
  coupleDiscountedPrice: PriceValue;

  // DISCOUNT PERCENTAGE

  menDiscountPercentage: PriceValue;
  womenDiscountPercentage: PriceValue;
  otherDiscountPercentage: PriceValue;
  coupleDiscountPercentage: PriceValue;
};

// ==========================================
// NORMALIZE USER GENDER
// ==========================================

export const normalizeUserEventGender = (
  gender: string | null | undefined,
): UserEventGender | null => {
  const value = gender?.trim().toUpperCase();

  switch (value) {
    case "MAN":
    case "MALE":
    case "MEN":
      return "MAN";

    case "WOMAN":
    case "FEMALE":
    case "WOMEN":
      return "WOMAN";

    case "OTHER":
    case "NON_BINARY":
    case "NON-BINARY":
      return "OTHER";

    default:
      return null;
  }
};

// ==========================================
// 1. GET EFFECTIVE TICKET PRICE
// ==========================================

const getEffectivePrice = (
  entryPrice: PriceValue,
  discountedPrice: PriceValue,
  discountPercentage: PriceValue,
): number | null => {
  if (entryPrice == null) {
    return null;
  }

  const basePrice = Number(entryPrice);

  const discount = Number(
    discountPercentage ?? 0,
  );

  const finalPrice =
    discount > 0 && discountedPrice != null
      ? Number(discountedPrice)
      : basePrice;

  if (
    !Number.isFinite(finalPrice) ||
    finalPrice < 0
  ) {
    return null;
  }

  return finalPrice;
};

// ==========================================
// 2. GET EVENT STARTING PRICE
// ==========================================

// ==========================================
// GET EVENT STARTING PRICE
// ==========================================

export const getEventStartingPrice = (
  event: EventPriceInput,

  userGender: UserEventGender | null = null,
): number | null => {
  const prices = getEventTicketPrices(
    event,
    userGender,
  );

  return prices.length > 0
    ? Math.min(...prices)
    : null;
};

// ==========================================
// 3. MATCH BUDGET FILTER
// ==========================================

// ==========================================
// MATCH EVENT BUDGET
// ==========================================

export const matchesEventBudget = (
  prices: number[],

  budget: UserEventBudgetFilter,
): boolean => {
  // No budget filter

  if (budget === "any") {
    return true;
  }

  // No applicable ticket prices

  if (prices.length === 0) {
    return false;
  }

  // Match any applicable ticket price

  return prices.some((price) => {
    switch (budget) {
      case "under_1000":
        return price < 1000;

      case "1000_3000":
        return (
          price >= 1000 &&
          price <= 3000
        );

      case "above_3000":
        return price > 3000;

      default:
        return true;
    }
  });
};

// ==========================================
// 4. MATCH WEEKEND / WEEKDAY FILTER
// ==========================================

export const matchesEventDay = (
  date: Date,
  timezone: string,
  when: UserEventWhenFilter,
): boolean => {
  if (when === "any") {
    return true;
  }

  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: timezone || "Asia/Kolkata",
  }).format(date);

  const isWeekend =
    day === "Sat" || day === "Sun";

  if (when === "weekend") {
    return isWeekend;
  }

  if (when === "weekdays") {
    return !isWeekend;
  }

  return true;
};

// ==========================================
// GET APPLICABLE TICKET PRICES
// ==========================================

export const getEventTicketPrices = (
  event: EventPriceInput,

  userGender: UserEventGender | null = null,
): number[] => {
  const prices: number[] = [];

  // ========================================
  // ADD VALID TICKET PRICE
  // ========================================

  const addPrice = (
    capacity: number | null,

    entryPrice: PriceValue,

    discountedPrice: PriceValue,

    discountPercentage: PriceValue,
  ) => {
    // Ignore ticket types without capacity

    if ((capacity ?? 0) <= 0) {
      return;
    }

    const price = getEffectivePrice(
      entryPrice,
      discountedPrice,
      discountPercentage,
    );

    if (
      price !== null &&
      Number.isFinite(price) &&
      price >= 0
    ) {
      prices.push(price);
    }
  };

  // ========================================
  // COUPLE EVENT PRICING
  // ========================================

  if (
    event.priceType === EventPriceType.PER_COUPLE
  ) {
    addPrice(
      event.coupleCapacity,
      event.coupleEntryPrice,
      event.coupleDiscountedPrice,
      event.coupleDiscountPercentage,
    );

    return prices;
  }

  // ========================================
  // MEN TICKET PRICING
  // ========================================

  if (
    userGender === null ||
    userGender === "MAN"
  ) {
    addPrice(
      event.menCapacity,
      event.menEntryPrice,
      event.menDiscountedPrice,
      event.menDiscountPercentage,
    );
  }

  // ========================================
  // WOMEN TICKET PRICING
  // ========================================

  if (
    userGender === null ||
    userGender === "WOMAN"
  ) {
    addPrice(
      event.womenCapacity,
      event.womenEntryPrice,
      event.womenDiscountedPrice,
      event.womenDiscountPercentage,
    );
  }

  // ========================================
  // OTHER TICKET PRICING
  // ========================================

  if (
    userGender === null ||
    userGender === "OTHER"
  ) {
    addPrice(
      event.otherCapacity,
      event.otherEntryPrice,
      event.otherDiscountedPrice,
      event.otherDiscountPercentage,
    );
  }

  return prices;
};