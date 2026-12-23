import { z } from "zod";

const topUp = z.object({
  amount: z
    .number()
    .positive("Amount must be greater than 0")
    .max(100000, "Maximum add money amount is 100000"),
  productId: z.string().min(1),
});

export const addMoneySchema = z.discriminatedUnion("platform", [
  topUp.extend({
    platform: z.literal("ios"),
    transactionId: z.string().regex(/^[0-9]{1,64}$/, "Invalid Apple transaction ID"),
  }),
  topUp.extend({
    platform: z.literal("android").optional(),
    orderId: z.string().min(1),
    purchaseToken: z.string().min(1),
  }),
]);

export type AddMoneyInput = z.infer<typeof addMoneySchema>;
