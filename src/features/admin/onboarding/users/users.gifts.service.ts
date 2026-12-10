import { Prisma } from "@prisma/client";


import {
  AdminUserGiftsQuery,
  AdminUserGiftDirection,
  AdminUserGiftStatus,
  AdminUserGiftItem,
  AdminUserGiftsPagination,
  AdminUserGiftsResponse,
} from "./users.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// GIFT SELECT
// ==========================================

const adminUserGiftSelect = {
  id: true,

  giftId: true,
  giftName: true,
  pricePaid: true,

  senderId: true,
  receiverId: true,

  targetType: true,
  targetId: true,

  walletTransactionId: true,

  requiredMessages: true,
  messagesSent: true,

  isUnlocked: true,
  unlockedAt: true,

  expiresAt: true,
  createdAt: true,

  // Gift master information

  gift: {
    select: {
      id: true,
      image: true,
      categoryId: true,

      category: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  // Sender information

  sender: {
    select: {
      id: true,
      full_name: true,
    },
  },

  // Receiver information

  receiver: {
    select: {
      id: true,
      full_name: true,
    },
  },
} satisfies Prisma.UserGiftSelect;

// ==========================================
// PRISMA GIFT PAYLOAD TYPE
// ==========================================

type AdminUserGiftRecord =
  Prisma.UserGiftGetPayload<{
    select: typeof adminUserGiftSelect;
  }>;

// ==========================================
// GET GIFT STATUS
// ==========================================

const getGiftStatus = (
  isUnlocked: boolean,
  expiresAt: Date,
  now: Date,
): AdminUserGiftStatus => {
  // Already unlocked

  if (isUnlocked) {
    return "UNLOCKED";
  }

  // Gift expired

  if (expiresAt.getTime() <= now.getTime()) {
    return "EXPIRED";
  }

  // Waiting for unlock

  return "LOCKED";
};

// ==========================================
// FORMAT GIFT ITEM
// ==========================================

const formatGiftItem = (
  item: AdminUserGiftRecord,
  direction: AdminUserGiftDirection,
  now: Date,
): AdminUserGiftItem => {
  // Sent gift -> display receiver
  // Received gift -> display sender

  const member =
    direction === "SENT"
      ? item.receiver
      : item.sender;

  return {
    id: item.id,

    giftId: item.giftId,

    // Historical gift name

    giftName: item.giftName,

    giftImage: item.gift.image,

    categoryId: item.gift.categoryId,

    categoryName: item.gift.category.name,

    // Historical gift price

    pricePaid: item.pricePaid,

    direction,

    // Other member details

    member: {
      id: member.id,
      fullName: member.full_name,
    },

    // Gift status

    status: getGiftStatus(
      item.isUnlocked,
      item.expiresAt,
      now,
    ),

    isUnlocked: item.isUnlocked,

    // Unlock progress

    requiredMessages: item.requiredMessages,

    messagesSent: item.messagesSent,

    // Dates

    unlockedAt: item.unlockedAt,

    expiresAt: item.expiresAt,

    createdAt: item.createdAt,

    // Target information

    targetType: item.targetType,

    targetId: item.targetId,

    // Wallet transaction

    walletTransactionId:
      item.walletTransactionId,
  };
};

// ==========================================
// BUILD PAGINATION
// ==========================================

const buildPagination = (
  page: number,
  limit: number,
  totalItems: number,
): AdminUserGiftsPagination => {
  const totalPages = Math.ceil(
    totalItems / limit,
  );

  return {
    page,

    limit,

    totalItems,

    totalPages,

    hasNextPage: page < totalPages,

    hasPreviousPage: page > 1,
  };
};

// ==========================================
// GET ADMIN USER GIFTS
// ==========================================

export const getAdminUserGifts = async (
  userId: string,
  query: AdminUserGiftsQuery,
): Promise<AdminUserGiftsResponse> => {
  const {
    sentPage,
    receivedPage,
    limit,
  } = query;

  const now = new Date();

  // ========================================
  // STEP 1 - CHECK USER EXISTS
  // ========================================

  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      id: true,
      full_name: true,
    },
  });

  if (!user) {
    throw new Error("User not found");
  }

  // ========================================
  // STEP 2 - PAGINATION
  // ========================================

  const sentSkip =
    (sentPage - 1) * limit;

  const receivedSkip =
    (receivedPage - 1) * limit;

  // ========================================
  // STEP 3 - FILTER CONDITIONS
  // ========================================

  const sentWhere: Prisma.UserGiftWhereInput = {
    senderId: userId,
  };

  const receivedWhere: Prisma.UserGiftWhereInput = {
    receiverId: userId,
  };

  // ========================================
  // STEP 4 - FETCH GIFTS DATA
  // ========================================

  const [
    sentGifts,

    receivedGifts,

    sentSummary,

    receivedSummary,
  ] = await prisma.$transaction(
    [
      // ====================================
      // GIFTS SENT
      // ====================================

      prisma.userGift.findMany({
        where: sentWhere,

        select: adminUserGiftSelect,

        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "desc",
          },
        ],

        skip: sentSkip,

        take: limit,
      }),

      // ====================================
      // GIFTS RECEIVED
      // ====================================

      prisma.userGift.findMany({
        where: receivedWhere,

        select: adminUserGiftSelect,

        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "desc",
          },
        ],

        skip: receivedSkip,

        take: limit,
      }),

      // ====================================
      // SENT GIFTS SUMMARY
      // ====================================

      prisma.userGift.aggregate({
        where: sentWhere,

        _count: {
          id: true,
        },

        _sum: {
          pricePaid: true,
        },
      }),

      // ====================================
      // RECEIVED GIFTS SUMMARY
      // ====================================

      prisma.userGift.aggregate({
        where: receivedWhere,

        _count: {
          id: true,
        },

        _sum: {
          pricePaid: true,
        },
      }),
    ],
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );

  // ========================================
  // STEP 5 - CALCULATE SUMMARY
  // ========================================

  const totalSent =
    sentSummary._count.id;

  const totalReceived =
    receivedSummary._count.id;

  const totalCoinsSpent =
    sentSummary._sum.pricePaid ?? 0;

  const totalReceivedGiftValue =
    receivedSummary._sum.pricePaid ?? 0;

  const totalGifts =
    totalSent + totalReceived;

  // ========================================
  // STEP 6 - FORMAT SENT GIFTS
  // ========================================

  const giftsSent = sentGifts.map(
    (item) =>
      formatGiftItem(
        item,
        "SENT",
        now,
      ),
  );

  // ========================================
  // STEP 7 - FORMAT RECEIVED GIFTS
  // ========================================

  const giftsReceived = receivedGifts.map(
    (item) =>
      formatGiftItem(
        item,
        "RECEIVED",
        now,
      ),
  );

  // ========================================
  // STEP 8 - BUILD FINAL RESPONSE
  // ========================================

  return {
    id: user.id,

    fullName: user.full_name,

    type: "gifts",

    // Summary

    summary: {
      totalGifts,

      totalSent,

      totalReceived,

      totalCoinsSpent,

      totalReceivedGiftValue,
    },

    // Sent gifts list

    giftsSent,

    // Received gifts list

    giftsReceived,

    // Independent pagination

    pagination: {
      sent: buildPagination(
        sentPage,
        limit,
        totalSent,
      ),

      received: buildPagination(
        receivedPage,
        limit,
        totalReceived,
      ),
    },
  };
};