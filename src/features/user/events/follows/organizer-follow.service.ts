import { prisma } from "../../../../prisma/prismaClient";
import type { OrganizerFollowResult } from "./organizer-follow.types";

export async function setOrganizerFollow(
  userId: string,
  businessId: string,
  isFollowing: boolean,
): Promise<OrganizerFollowResult | null> {
  const business = await prisma.businessDetails.findUnique({
    where: { id: businessId },
    select: { status: true },
  });
  if (!business || (isFollowing && business.status !== "ACTIVE")) return null;

  if (isFollowing) {
    await prisma.organizerFollow.createMany({
      data: [{ userId, businessId }],
      skipDuplicates: true,
    });
  } else {
    await prisma.organizerFollow.deleteMany({ where: { userId, businessId } });
  }

  return { businessId, isFollowing };
}
