import { Router, type NextFunction, type Response } from "express";

import {
    confirmCheckInController,
    checkOutController,
    getCheckInGuestsController,
    getCheckInSummaryController,
  verifyCheckInController,
} from "./check-in.controller";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { prisma } from "../../../../prisma/prismaClient";
import type { PartnerRequest } from "../../../../types/partnerAuth.types";


const router = Router();
const organizerAccess = requirePartnerRole("ORGANIZER");
const hostAccess = requirePartnerRole("HOST");

const requireCheckInAccess = (requireGuestList = false) =>
  (req: PartnerRequest, res: Response, next: NextFunction) => {
    if (req.partner?.role !== "HOST") {
      return organizerAccess(req, res, next);
    }

    return hostAccess(req, res, () => {
      const hostId = req.partner?.hostId;
      if (!hostId) {
        return res.status(403).json({
          success: false,
          message: "Host access required",
        });
      }

      return prisma.host.findUnique({
        where: { id: hostId },
        select: { canCheckInGuests: true, canViewGuestList: true },
      }).then((host) => {
        if (!host?.canCheckInGuests || (requireGuestList && !host.canViewGuestList)) {
          return res.status(403).json({
            success: false,
            message: "Host does not have permission to access this check-in feature",
          });
        }

        return next();
      }).catch(next);
    });
  };

const checkInAccess = requireCheckInAccess();

// ==========================================
// VERIFY EVENT TICKET
// ==========================================

router.post(
  ["/check-in/verify", "/events/:eventId/check-in/verify"],
  partnerAuthMiddleware,
  checkInAccess,
  verifyCheckInController
);


// ==========================================
// 1. GET CHECK-IN SUMMARY
// ==========================================

router.get(
  "/events/:eventId/check-in/summary",
  partnerAuthMiddleware,
  checkInAccess,
  getCheckInSummaryController
);

// ==========================================
// 2. GET CHECK-IN GUEST LIST
// ==========================================

router.get(
  "/events/:eventId/check-in/guests",
  partnerAuthMiddleware,
  requireCheckInAccess(true),
  getCheckInGuestsController
);


// ==========================================
// 4. CONFIRM GUEST CHECK-IN
// ==========================================

router.post(
  "/events/:eventId/check-in/confirm",
  partnerAuthMiddleware,
  checkInAccess,
  confirmCheckInController
);

router.post(
  "/events/:eventId/check-out",
  partnerAuthMiddleware,
  checkInAccess,
  checkOutController
);

export default router;
