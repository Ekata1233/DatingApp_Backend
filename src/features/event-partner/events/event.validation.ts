
import { z } from "zod";
import {
  EventVisibility,
  EventPhotoType,
  EventPriceType,
  VenueType,
  CrowdMix,
  EventIntent,
  EventDressCode,
  EventSafetyOption,
  type Prisma,
  TripType,
  EventStatus,
   EventDateStatus,
  EventReactiveStatus,
} from "@prisma/client";

// Common validators
const uuid = z.string().uuid();

const text = z.string().trim().min(1);

const optionalText = z.string().trim().nullable().optional();

const dateTime = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));

const optionalDateTime = dateTime.nullable().optional();

const capacity = z.number().int().min(0).nullable().optional();

const price = z
  .number()
  .finite()
  .min(0)
  .max(99999999.99)
  .nullable()
  .optional();

const percentage = z
  .number()
  .finite()
  .min(0)
  .max(100)
  .nullable()
  .optional();

const stringArray = z.array(z.string().trim());

const sortOrder = z.number().int().min(0);

// Only actual event duration types.
// BOTH is allowed for categories, not events.
export const eventDurationSchema = z.enum([
  "SINGLE_DAY",
  "MULTI_DAY",
]);

// Event Photos
const eventPhotoSchema = z.object({
  photoUrl: z.string().url(),
  fileId: optionalText,
  photoType: z.nativeEnum(EventPhotoType),
  sortOrder,
}).strict();

// Event Dates
const eventDateSchema = z.object({
  startDateTime: dateTime,
  endDateTime: optionalDateTime,
  gateOpensAt: optionalDateTime,
  timezone: z.string().default("Asia/Kolkata"),
  isPrimary: z.boolean().default(false),
  isMoreDate: z.boolean().default(false),
}).strict().superRefine((data, ctx) => {
  if (
    data.endDateTime &&
    data.endDateTime <= data.startDateTime
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["endDateTime"],
      message: "End date must be after start date",
    });
  }

  if (
    data.gateOpensAt &&
    data.gateOpensAt > data.startDateTime
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["gateOpensAt"],
      message: "Gate opening must be before event start",
    });
  }

  try {
    new Intl.DateTimeFormat("en-IN", {
      timeZone: data.timezone,
    });
  } catch {
    ctx.addIssue({
      code: "custom",
      path: ["timezone"],
      message: "Invalid timezone",
    });
  }
});

// Event Venue
const eventVenueSchema = z.object({
  venueName: optionalText,
  fullAddress: optionalText,
  venueType: z.nativeEnum(VenueType).nullable().optional(),
  venueCapacity: capacity,

  whySpecial: stringArray.optional(),
  tags: stringArray.optional(),
  photoUrl: optionalText,

  exactMeetingPoint: optionalText,
  distanceFromCity: optionalText,
  landmark: optionalText,
  parking: optionalText,
  publicTransport: optionalText,
  googleMapsLink: optionalText,

  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
}).strict();

const eventExperienceSchema = z.object({
  icon: optionalText,
  time: optionalText,
  title: optionalText,
  description: optionalText,
  photoUrl: optionalText,
  tags: stringArray.optional(),
  location: optionalText,
  sortOrder,
}).strict();

type TripDayInput = Omit<
  Prisma.TripDayUncheckedCreateWithoutTripDetailsInput,
  "id" | "stayId" | "stops" | "games"
> & {
  stayRef?: string | null;
  stops?: Prisma.TripStopCreateWithoutTripDayInput[];
  games?: Prisma.TripGameCreateWithoutTripDayInput[];
};

type TripDetailsPayload = Omit<
  Prisma.TripDetailsUncheckedCreateWithoutEventInput,
  "id" | "days" | "stays" | "places" | "roomOptions"
> & {
  days?: TripDayInput[];
  stays?: (Prisma.TripStayUncheckedCreateWithoutTripDetailsInput & {
    clientRef: string;
  })[];
  places?: (Omit<Prisma.TripPlaceCreateWithoutTripDetailsInput, "whySpecial"> & {
    whySpecial?: string[];
  })[];
  roomOptions?: Prisma.TripRoomOptionCreateWithoutTripDetailsInput[];
};

// Accept draft trip details.
// Pickup city is supported for SINGLE_DAY and MULTI_DAY.

const tripDetailsSchema = z
  .object({
    pickupCity: optionalText,
  })
  .passthrough()
  .transform(
    (details) => details as TripDetailsPayload,
  );

// Event FAQ
const eventFAQSchema = z.object({
  question: optionalText,
  answer: optionalText,
  sortOrder,
}).strict();

// Main Create / Update Event Schema
export const saveEventSchema = z.object({
  // If provided: UPDATE
  // If not provided: CREATE
  eventId: uuid.optional(),

  // Basics
  eventDurationType: eventDurationSchema.optional(),
  tripType: z.nativeEnum(TripType).nullable().optional(),
  categoryId: uuid.nullable().optional(),

  title: optionalText,
  tagline: optionalText,
  about: optionalText,

  visibility: z.nativeEnum(
    EventVisibility
  ).nullable().optional(),

  // Photos
  photos: z.array(eventPhotoSchema).optional(),
  highlightsCaption: optionalText,

  // Dates
  dates: z.array(eventDateSchema).optional(),

  // Single-day relations
  venue: eventVenueSchema.nullable().optional(),
  experienceSubtitle: optionalText,
  experience: z.array(eventExperienceSchema).optional(),

  // Multi-day relations
  tripDetails: tripDetailsSchema.nullable().optional(),

  // Pricing
  priceType: z.nativeEnum(EventPriceType).optional(),
  totalCapacity: capacity,

  // Individual pricing
  menCapacity: capacity,
  womenCapacity: capacity,
  otherCapacity: capacity,

  menEntryPrice: price,
  womenEntryPrice: price,
  otherEntryPrice: price,

  menDiscountPercentage: percentage,
  womenDiscountPercentage: percentage,
  otherDiscountPercentage: percentage,

  // Couple pricing
  coupleCapacity: capacity,
  coupleEntryPrice: price,
  coupleDiscountPercentage: percentage,

  // Booking restrictions
  maxTicketsPerPerson: z.number().int().min(1).optional(),
  waitlistEnabled: z.boolean().optional(),

  // Crowd
  crowdMix: z.nativeEnum(CrowdMix).nullable().optional(),

  minAge: z.number().int().min(18).max(100).nullable().optional(),
  maxAge: z.number().int().min(18).max(100).nullable().optional(),

  groupSize: capacity,

  intent: z.nativeEnum(EventIntent).nullable().optional(),

  // Included and packing
  included: stringArray.optional(),
  notIncluded: stringArray.optional(),
  whatToBring: stringArray.optional(),

  dressCode: z.nativeEnum(EventDressCode).optional(),

  // Group chat
  groupChatTitle: optionalText,
  groupChatDescription: optionalText,
  groupChatOpensAt: optionalDateTime,

  // Reminders
  reminderTitle: optionalText,
  reminderDescription: optionalText,
  reminderTimes: z.array(dateTime).optional(),

  // Host
  hostId: uuid.nullable().optional(),
  hostPhotoUrl: optionalText,
  hostTitle: optionalText,
  hostSpeciality: optionalText,
  hostLanguages: stringArray.optional(),
  hostMessage: optionalText,
  afterEventLine: stringArray.optional(),

  // Cancellation
  cancellationPolicyId: z
    .union([z.number(), z.string().trim().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().positive().max(2147483647))
    .nullable()
    .optional(),
  refundPolicy: optionalText,
  reschedulingPolicy: optionalText,

  // Rules and Safety
  rules: stringArray.optional(),

  safetyOptions: z.array(
    z.nativeEnum(EventSafetyOption)
  ).optional(),

  // FAQs
  faqs: z.array(eventFAQSchema).optional(),

  // Draft progress
  currentStep: z.number().int().min(1).optional(),

  completedSteps: z.array(
    z.number().int().min(1)
  ).optional(),

}).strict();

// GET all events query validation
// GET all events query validation
export const getEventsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number()
    .int().min(1).max(100).default(20),

  eventDurationType: eventDurationSchema.optional(),

  tripType: z.nativeEnum(TripType).optional(),

  categoryId: uuid.optional(),

  city: z.string().trim().min(1).optional(),

  // Event status filter
  status: z.nativeEnum(EventStatus).optional(),

  // Event date status filter - NEW
  eventDateStatus: z.nativeEnum(EventDateStatus).optional(),

  eventReactiveStatus: z
    .nativeEnum(EventReactiveStatus)
    .optional(),

  search: z.string().trim().optional(),
}).strict();

export const eventIdSchema = uuid;


// ======================================================
// PAUSE EVENT VALIDATION
// ======================================================

export const pauseEventSchema = z.object({
  pauseReason: z
    .string()
    .trim()
    .min(1, "Pause reason is required")
    .max(1000, "Pause reason cannot exceed 1000 characters"),
}).strict();

// ======================================================
// COMPLETE EVENT VALIDATION
// ======================================================

export const completeEventSchema = z.object({
  eventDateId: z
    .string()
    .uuid("Invalid event date ID"),
}).strict();

// ======================================================
// CANCEL EVENT VALIDATION
// ======================================================

export const cancelEventSchema = z
  .object({
    eventDateId: z.string().uuid({
      message: "Invalid event date ID",
    }),

    cancellationReason: z
      .string()
      .trim()
      .min(1, "Cancellation reason is required")
      .max(
        1000,
        "Cancellation reason cannot exceed 1000 characters",
      ),
  })
  .strict();






