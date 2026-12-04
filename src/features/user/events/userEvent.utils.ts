import { EventPriceType, Prisma } from "@prisma/client";
import { UserEventBudgetFilter, UserEventWhenFilter } from "./userEvent.types";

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
  priceType: EventPriceType;

  menEntryPrice: PriceValue;
  womenEntryPrice: PriceValue;
  otherEntryPrice: PriceValue;
  coupleEntryPrice: PriceValue;

  menDiscountedPrice: PriceValue;
  womenDiscountedPrice: PriceValue;
  otherDiscountedPrice: PriceValue;
  coupleDiscountedPrice: PriceValue;

  menDiscountPercentage: PriceValue;
  womenDiscountPercentage: PriceValue;
  otherDiscountPercentage: PriceValue;
  coupleDiscountPercentage: PriceValue;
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

  if (discount > 0 && discountedPrice != null) {
    return Number(discountedPrice);
  }

  return basePrice;
};

// ==========================================
// 2. GET EVENT STARTING PRICE
// ==========================================

export const getEventStartingPrice = (
  event: EventPriceInput,
): number | null => {
  // Couple event pricing

  if (
    event.priceType === EventPriceType.PER_COUPLE
  ) {
    return getEffectivePrice(
      event.coupleEntryPrice,
      event.coupleDiscountedPrice,
      event.coupleDiscountPercentage,
    );
  }

  // Individual event pricing

  const prices = [
    getEffectivePrice(
      event.menEntryPrice,
      event.menDiscountedPrice,
      event.menDiscountPercentage,
    ),

    getEffectivePrice(
      event.womenEntryPrice,
      event.womenDiscountedPrice,
      event.womenDiscountPercentage,
    ),

    getEffectivePrice(
      event.otherEntryPrice,
      event.otherDiscountedPrice,
      event.otherDiscountPercentage,
    ),
  ].filter(
    (price): price is number =>
      price !== null &&
      Number.isFinite(price) &&
      price >= 0,
  );

  return prices.length > 0
    ? Math.min(...prices)
    : null;
};

// ==========================================
// 3. MATCH BUDGET FILTER
// ==========================================

export const matchesEventBudget = (
  price: number | null,
  budget: UserEventBudgetFilter,
): boolean => {
  if (budget === "any") {
    return true;
  }

  if (price === null) {
    return false;
  }

  switch (budget) {
    case "under_1000":
      return price < 1000;

    case "1000_3000":
      return price >= 1000 && price <= 3000;

    case "above_3000":
      return price > 3000;

    default:
      return true;
  }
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