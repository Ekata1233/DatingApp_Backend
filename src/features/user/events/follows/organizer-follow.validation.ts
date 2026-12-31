import { z } from "zod";
import type { OrganizerFollowParams } from "./organizer-follow.types";

export const organizerFollowParamsSchema = z.object({
  businessId: z.string().uuid(),
}) satisfies z.ZodType<OrganizerFollowParams>;
