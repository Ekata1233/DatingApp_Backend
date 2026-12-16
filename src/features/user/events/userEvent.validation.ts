import { EventDurationType } from "@prisma/client";
import { z } from "zod";



export const getUserEventsQuerySchema = z.object({
  type: z
    .enum(["all", "trending", "popular", "weekend"])
    .default("all"),

  // Search
  search: z.string().trim().max(100).optional(),
  city: z.string().trim().min(1).max(100).optional(),

  // Category filter - NEW
  categoryId: z
    .string()
    .uuid({
      message: "Invalid category ID",
    })
    .optional(),

  // When filter
  when: z
    .enum(["any", "weekend", "weekdays"])
    .default("any"),

  // Budget filter
  budget: z
    .enum(["any", "under_1000", "1000_3000", "above_3000"])
    .default("any"),

  // Event duration filter
  eventDurationType: z.nativeEnum(EventDurationType).optional(),

  // Sorting
  sortBy: z
    .enum(["recommended", "price_low_to_high", "price_high_to_low"])
    .default("recommended"),

  // Pagination
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type UserEventListType = z.infer<
  typeof getUserEventsQuerySchema
>["type"];
export const getUserReactivationIdSchema = z
  .string()
  .uuid({
    message: "Invalid reactivation ID",
  });
// ======================================================
// EVENT CHECKOUT VALIDATION
// ======================================================

export const calculateEventCheckoutSchema = z
  .object({
    eventDateId: z.string().uuid({
      message: "Invalid event date ID",
    }),

    tickets: z
      .array(
        z
          .object({
            ticketType: z.enum(["MEN", "WOMEN", "OTHER", "COUPLE"]),

            quantity: z
              .number()
              .int()
              .min(1, "Minimum one ticket is required")
              .max(100),
          })
          .strict(),
      )
      .min(1, "Tickets are required")
      .max(4),

    couponCode: z.string().trim().min(1).max(50).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const ticketTypes = new Set<string>();

    data.tickets.forEach((ticket, index) => {
      if (ticketTypes.has(ticket.ticketType)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ["tickets", index, "ticketType"],

          message: "Duplicate ticket type is not allowed",
        });
      }

      ticketTypes.add(ticket.ticketType);
    });
  });

export const checkoutEventIdSchema = z.string().uuid({
  message: "Invalid event ID",
});

export const getUserEventIdSchema = z.string().uuid({
  message: "Invalid event ID",
});
