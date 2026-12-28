import {
  Prisma,
  TransactionSource,
  TransactionStatus,
  TransactionType,
} from "@prisma/client";

export async function updateDateInvites(
  tx: Prisma.TransactionClient,
  planId: string,
  hostId: string,
  requesterId: string,
  confirmation: {
    confirmedDateId: string;
    participantLimit: number;
    approvedParticipants: number;
    remainingSlots: number;
  },
) {
  const full = confirmation.remainingSlots === 0;
  const invites = await tx.chatMessage.findMany({
    where: {
      datePlanId: planId,
      senderId: hostId,
      messageType: "DATE_INVITE",
      deletedAt: null,
      metadata: { path: ["status"], equals: "PENDING" },
      conversation: full ? undefined : {
        participants: { some: { userId: requesterId } },
      },
    },
    include: {
      conversation: { select: { participants: { select: { userId: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  const updates = [];
  for (const invite of invites) {
    const others = invite.conversation.participants.filter(p => p.userId !== hostId);
    if (others.length !== 1) continue;

    const receiverId = others[0].userId;
    const approved = receiverId === requesterId;
    if (!approved && !full) continue;

    const message = await tx.chatMessage.update({
      where: { id: invite.id },
      data: {
        metadata: {
          ...(invite.metadata as Prisma.JsonObject),
          ...(approved ? confirmation : {}),
          status: approved ? "APPROVED" : "REQUEST_CLOSED",
        },
      },
    });
    updates.push({ receiverId, message });
  }
  return updates;
}

export const DATE_PLAN_WALLET_PRICE = 10;

export const deductDatePlanAmountFromWallet = async (
  userId: string,
  amount: number,
  tx: Prisma.TransactionClient
) => {
  const wallet = await tx.wallet.findUnique({
    where: {
      userId,
    },
  });

  if (!wallet) {
    throw new Error(
      "You don't have any date plan credits or wallet balance."
    );
  }

  const amountDecimal = new Prisma.Decimal(amount);

  if (wallet.balance.lessThan(amountDecimal)) {
    throw new Error(
      `Insufficient wallet balance. ₹${amount} is required to publish a date plan.`
    );
  }

  const balanceBefore = wallet.balance;

  const balanceAfter =
    balanceBefore.minus(amountDecimal);

  const updatedWallet = await tx.wallet.update({
    where: {
      id: wallet.id,
    },
    data: {
      balance: balanceAfter,
    },
  });

  const walletTransaction =
    await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        amount: amountDecimal,
        type: TransactionType.PURCHASE,
        status: TransactionStatus.SUCCESS,
        source:TransactionSource.WALLET_TOPUP,
        referenceId: null,
        description:"Date plan publish purchase",
        balanceBefore,
        balanceAfter,
      },
    });

  return {
    wallet: updatedWallet,
    transaction: walletTransaction,
    amountCharged: amountDecimal,
  };
};