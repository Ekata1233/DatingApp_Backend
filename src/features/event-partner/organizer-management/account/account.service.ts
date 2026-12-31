import { prisma } from "../../../../prisma/prismaClient";
import { AuthenticatedPartner } from "../../../../types/partnerAuth.types";
import { clearedRefresh } from "../../auth/partnerToken.service";

export async function softDeleteOrganizer(partner: AuthenticatedPartner) {
  // Check ownership and the current session in the same write, even for unscoped tokens.
  const result = await prisma.eventPartner.updateMany({
    where: {
      id: partner.id,
      sessionId: partner.sessionId,
      accountStatus: "ACTIVE",
      deletedAt: null,
      businesses: { some: partner.businessId ? { id: partner.businessId } : {} },
    },
    data: {
      accountStatus: "DELETED",
      deletedAt: new Date(),
      sessionId: null,
      ...clearedRefresh,
      deviceToken: null,
    },
  });
  return result.count === 1;
}
