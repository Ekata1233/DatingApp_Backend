import type { EventVisibility, Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import { createNotification } from "../../notification/notification.service";

export async function notifyEventPublished(
  eventId: string,
  eventTitle: string | null,
  visibility: EventVisibility | null,
  businessId: string,
) {
  if (!visibility) return;

  const now = new Date();
  const audience: Prisma.UserWhereInput = {
    account_status: "ACTIVE",
    deleted_at: null,
  };
  if (visibility === "VIP_AND_VIP_ELITE") {
    audience.userPackages = {
      some: {
        status: "ACTIVE",
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gt: now } }],
        package: { name: { in: ["VIP", "VIP_ELITE"] } },
      },
    };
  }

  const batchSize = 10;
  let after: string | undefined;
  while (true) {
    const users: { id: string }[] = await prisma.user.findMany({
      where: { ...audience, id: { gt: after } },
      select: { id: true },
      orderBy: { id: "asc" },
      take: batchSize,
    });
    await Promise.all(users.map(({ id: receiverId }) =>
      createNotification({
        senderId: null,
        receiverId,
        type: "EVENT_PUBLISHED",
        title: "New event published 🎉",
        message: eventTitle ? `${eventTitle} is now live!` : "A new event is now live!",
        data: { eventId, businessId, eventTitle: eventTitle ?? "", receiverId, type: "EVENT_PUBLISHED" },
      }).catch((error) => {
        console.error("Failed to send event publication notification", eventId, receiverId, error);
      }),
    ));
    if (users.length < batchSize) return;
    after = users[users.length - 1].id;
  }
}
