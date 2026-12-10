import { Router } from "express";
import { z } from "zod";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { requireHostPermission } from "../../../../middleware/hostPermission.middleware";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";
import { prisma } from "../../../../prisma/prismaClient";
import { getEventPayoutSummaryController } from "./eventPayout.controller";

const router = Router();
const organizerAccess = requirePartnerRole("ORGANIZER");
const hostAccess = requirePartnerRole("HOST");
const hostPayoutAccess = requireHostPermission("canManagePayouts");
const businessIdSchema = z.guid();

router.get(
  "/events/:eventId/payout-so-far",
  partnerAuthMiddleware,
  async (req: PartnerRequest, res, next) => {
    const partner = req.partner;
    if (partner?.role === "HOST") {
      return hostAccess(req, res, () => hostPayoutAccess(req, res, next));
    }

    // Login tokens can be unscoped until the partner selects a role.
    const businessId = businessIdSchema.safeParse(req.query.businessId);
    if (partner && !partner.role && businessId.success) {
      const business = await prisma.businessDetails.findFirst({
        where: { id: businessId.data, partnerId: partner.id },
        select: { id: true },
      });
      if (!business) {
        return hostAccess(req, res, () => hostPayoutAccess(req, res, next));
      }
    }

    return organizerAccess(req, res, next);
  },
  getEventPayoutSummaryController,
);

export default router;
