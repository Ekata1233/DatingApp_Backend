import { z } from "zod";

const title = z.string().trim().min(1, "Title is required").max(150);

const policySchema = z.object({
  id: z.number().int().positive().max(2147483647).optional(),
  title,
  description: z.string().trim().min(1, "Description is required").max(5000),
}).strict();

export const addEventCancellationPolicySchema = z.union([
  policySchema,
  z.array(policySchema).min(1, "Provide at least one policy").max(100),
]);

export const getEventCancellationPoliciesSchema = z.object({
  title: title.optional(),
}).strict();

export type AddEventCancellationPolicyDTO = z.infer<typeof addEventCancellationPolicySchema>;
