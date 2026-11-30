import { z } from "zod";
import { myTicketTabs, type MyTicketsQuery } from "./my-tickets.types";

export const myTicketsQuerySchema = z.strictObject({
  tab: z.enum(myTicketTabs).default("upcoming"),
  category: z.string().trim().min(1).max(100).default("all"),
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().min(1).max(1_000_000)).default(1),
  limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().min(1).max(100)).default(20),
}) satisfies z.ZodType<MyTicketsQuery>;
