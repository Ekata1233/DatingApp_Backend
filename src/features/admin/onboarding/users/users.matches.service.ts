import { Prisma } from "@prisma/client";


import {
  AdminUserMatchesQuery,
  AdminMatchItem,
  AdminMatchMember,
} from "./users.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// HELPER: CALCULATE AGE
// ==========================================

const calculateAge = (
  birthDate: Date | null,
): number | null => {
  if (!birthDate) return null;

  const now = new Date();

  let age =
    now.getUTCFullYear() -
    birthDate.getUTCFullYear();

  const monthDifference =
    now.getUTCMonth() -
    birthDate.getUTCMonth();

  if (
    monthDifference < 0 ||
    (
      monthDifference === 0 &&
      now.getUTCDate() < birthDate.getUTCDate()
    )
  ) {
    age--;
  }

  return age >= 0 ? age : null;
};

// ==========================================
// HELPER: OTHER MATCH MEMBER
// ==========================================

const getOtherMemberId = (
  userId: string,
  user1Id: string,
  user2Id: string,
): string => {
  return user1Id === userId
    ? user2Id
    : user1Id;
};

// ==========================================
// HELPER: EXPIRY STATUS
// ==========================================

const getUnlockStatus = (
  isUnlocked: boolean,
  expiresAt: Date | null,
  now: Date,
): string => {
  if (isUnlocked) {
    return "UNLOCKED";
  }

  if (
    expiresAt &&
    expiresAt.getTime() <= now.getTime()
  ) {
    return "EXPIRED";
  }

  return "PENDING";
};

// ==========================================
// HELPER: SORT BY DATE
// ==========================================

const sortByLatest = (
  items: AdminMatchItem[],
): AdminMatchItem[] => {
  return items.sort(
    (a, b) =>
      b.createdAt.getTime() -
      a.createdAt.getTime(),
  );
};

// ==========================================
// GET MEMBER DETAILS MAP
// ==========================================

const getMembersMap = async (
  memberIds: string[],
  now: Date,
): Promise<Map<string, AdminMatchMember>> => {
  const uniqueIds = [...new Set(memberIds)];

  if (!uniqueIds.length) {
    return new Map();
  }

  const users = await prisma.user.findMany({
    where: {
      id: {
        in: uniqueIds,
      },
    },

    select: {
      id: true,
      full_name: true,
      birth_date: true,
      gender: true,
      account_status: true,

      profile: {
        select: {
          city: true,
        },
      },

      photos: {
        where: {
          media_type: "IMAGE",
        },

        select: {
          media_url: true,
        },

        orderBy: [
          { is_primary: "desc" },
          { order: "asc" },
          { created_at: "asc" },
        ],

        take: 1,
      },

      userPackages: {
        where: {
          status: "ACTIVE",

          startDate: {
            lte: now,
          },

          OR: [
            {
              endDate: null,
            },
            {
              endDate: {
                gt: now,
              },
            },
          ],
        },

        select: {
          package: {
            select: {
              name: true,
            },
          },

          currentPackage: {
            select: {
              name: true,
            },
          },
        },

        orderBy: {
          startDate: "desc",
        },

        take: 1,
      },
    },
  });

  const memberMap =
    new Map<string, AdminMatchMember>();

  for (const user of users) {
    const activePackage =
      user.userPackages[0];

    const packageName =
      activePackage?.currentPackage?.name ??
      activePackage?.package?.name ??
      "FREE";

    memberMap.set(user.id, {
      id: user.id,
      fullName: user.full_name,
      age: calculateAge(user.birth_date),
      gender: user.gender,

      profilePhoto:
        user.photos[0]?.media_url ?? null,

      city:
        user.profile?.city ?? null,

      package: packageName,

      accountStatus:
        user.account_status,
    });
  }

  return memberMap;
};

// ==========================================
// GET CONVERSATION DETAILS MAP
// ==========================================

const getConversationMap = async (
  userId: string,
  memberIds: string[],
) => {
  const conversationMap = new Map<
    string,
    {
      conversationId: string;
      hasMessages: boolean;
      lastMessageAt: Date | null;
    }
  >();

  if (!memberIds.length) {
    return conversationMap;
  }

  const conversations =
    await prisma.conversation.findMany({
      where: {
        AND: [
          {
            participants: {
              some: {
                userId,
              },
            },
          },
          {
            participants: {
              some: {
                userId: {
                  in: memberIds,
                },
              },
            },
          },
        ],
      },

      select: {
        id: true,

        participants: {
          select: {
            userId: true,
          },
        },

        messages: {
          where: {
            deletedAt: null,
          },

          select: {
            createdAt: true,
          },

          orderBy: {
            createdAt: "desc",
          },

          take: 1,
        },
      },

      orderBy: {
        updatedAt: "desc",
      },
    });

  for (const conversation of conversations) {
    // Only direct conversations

    if (
      conversation.participants.length !== 2
    ) {
      continue;
    }

    const otherMember =
      conversation.participants.find(
        (participant) =>
          participant.userId !== userId,
      );

    if (!otherMember) {
      continue;
    }

    if (
      conversationMap.has(otherMember.userId)
    ) {
      continue;
    }

    conversationMap.set(
      otherMember.userId,
      {
        conversationId: conversation.id,

        hasMessages:
          conversation.messages.length > 0,

        lastMessageAt:
          conversation.messages[0]
            ?.createdAt ?? null,
      },
    );
  }

  return conversationMap;
};

// ==========================================
// GET ADMIN USER MATCHES DETAILS
// ==========================================

export const getAdminUserMatches = async (
  userId: string,
  query: AdminUserMatchesQuery,
) => {
  const {
    subType,
    page,
    limit,
    search,
  } = query;

  const now = new Date();

  const skip = (page - 1) * limit;

  // ========================================
  // STEP 1 - VALIDATE USER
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
  // STEP 2 - BASE MATCH CONDITIONS
  // ========================================

  const matchWhere: Prisma.UserMatchWhereInput = {
    OR: [
      {
        user1Id: userId,
      },
      {
        user2Id: userId,
      },
    ],
  };

  // ========================================
  // STEP 3 - FETCH INTERACTION DATA
  // ========================================

  const [
    allMatches,
    sentSwipes,
    receivedSwipes,
    sentRoses,
    receivedRoses,
    sentCompliments,
    receivedCompliments,
    sentGifts,
    receivedGifts,
    confirmedDates,
  ] = await Promise.all([
    // All matches

    prisma.userMatch.findMany({
      where: matchWhere,

      orderBy: {
        matched_at: "desc",
      },
    }),

    // Sent likes and superlikes

    prisma.userSwipe.findMany({
      where: {
        swiperId: userId,

        action: {
          in: ["LIKE", "SUPERLIKE"],
        },
      },

      orderBy: {
        created_at: "desc",
      },
    }),

    // Received likes and superlikes

    prisma.userSwipe.findMany({
      where: {
        targetUserId: userId,

        action: {
          in: ["LIKE", "SUPERLIKE"],
        },
      },

      orderBy: {
        created_at: "desc",
      },
    }),

    // Sent roses

    prisma.userRose.findMany({
      where: {
        senderId: userId,
      },

      orderBy: {
        createdAt: "desc",
      },
    }),

    // Received roses

    prisma.userRose.findMany({
      where: {
        receiverId: userId,
      },

      orderBy: {
        createdAt: "desc",
      },
    }),

    // Sent compliments

    prisma.userCompliment.findMany({
      where: {
        senderId: userId,
      },

      select: {
        id: true,
        senderId: true,
        receiverId: true,
        targetType: true,
        targetId: true,
        status: true,
        createdAt: true,
      },

      orderBy: {
        createdAt: "desc",
      },
    }),

    // Received compliments

    prisma.userCompliment.findMany({
      where: {
        receiverId: userId,
      },

      select: {
        id: true,
        senderId: true,
        receiverId: true,
        targetType: true,
        targetId: true,
        status: true,
        createdAt: true,
      },

      orderBy: {
        createdAt: "desc",
      },
    }),

    // Sent gifts

    prisma.userGift.findMany({
      where: {
        senderId: userId,
      },

      orderBy: {
        createdAt: "desc",
      },
    }),

    // Received gifts

    prisma.userGift.findMany({
      where: {
        receiverId: userId,
      },

      orderBy: {
        createdAt: "desc",
      },
    }),

    // Confirmed date records

    prisma.dateConfirmed.findMany({
      where: {
        OR: [
          {
            hostUserId: userId,
          },
          {
            participantId: userId,
          },
        ],

        eventDateTime: {
          gte: now,
        },
      },

      select: {
        id: true,
        hostUserId: true,
        participantId: true,
        status: true,
        eventDateTime: true,
      },
    }),
  ]);

  // ========================================
  // STEP 4 - ACTIVE MATCH MAP
  // ========================================

  const activeMatches = allMatches.filter(
    (match) =>
      match.is_active &&
      !match.is_deleted,
  );

  const activeMatchMap = new Map<
    string,
    (typeof activeMatches)[number]
  >();

  for (const match of activeMatches) {
    const memberId = getOtherMemberId(
      userId,
      match.user1Id,
      match.user2Id,
    );

    activeMatchMap.set(memberId, match);
  }

  const isMemberMatched = (
    memberId: string,
  ): boolean => {
    return activeMatchMap.has(memberId);
  };

  // ========================================
  // STEP 5 - CONFIRMED DATE MEMBER SET
  // ========================================

  const confirmedDateMembers =
    new Set<string>();

  for (const date of confirmedDates) {
    // Verify this status against your
    // ConfirmedDateStatus enum.

    if (String(date.status) !== "CONFIRMED") {
      continue;
    }

    const memberId =
      date.hostUserId === userId
        ? date.participantId
        : date.hostUserId;

    confirmedDateMembers.add(memberId);
  }

  // ========================================
  // STEP 6 - FORMAT ACTIVE MATCHES
  // ========================================

  const matchItems: AdminMatchItem[] =
    activeMatches.map((match) => {
      const memberId = getOtherMemberId(
        userId,
        match.user1Id,
        match.user2Id,
      );

      let status = "MATCHED_NEW";

      if (match.last_message_at) {
        status = "MATCHED_CHATTING";
      }

      if (
        confirmedDateMembers.has(memberId)
      ) {
        status = "DATE_CONFIRMED";
      }

      return {
        id: match.id,
        memberId,

        type: "MATCH",
        direction: "MUTUAL",

        status,

        isMatched: true,

        matchSource: "UNKNOWN",

        createdAt: match.matched_at,
        matchedAt: match.matched_at,

        lastMessageAt:
          match.last_message_at,
      };
    });

  // ========================================
  // STEP 7 - FORMAT SENT LIKES
  // ========================================

  const likeItems: AdminMatchItem[] =
    sentSwipes
      .filter(
        (swipe) => swipe.action === "LIKE",
      )
      .map((swipe) => {
        const match = activeMatchMap.get(
          swipe.targetUserId,
        );

        return {
          id: swipe.id,

          memberId: swipe.targetUserId,

          type: "LIKE",
          direction: "SENT",

          status: match
            ? "MATCHED"
            : "SENT",

          isMutual: swipe.isMutual,

          isMatched: Boolean(match),

          createdAt: swipe.created_at,

          matchedAt:
            match?.matched_at ?? null,
        };
      });

  // ========================================
  // STEP 8 - FORMAT SUPERLIKES
  // ========================================

  const superlikeItems: AdminMatchItem[] =
    sentSwipes
      .filter(
        (swipe) =>
          swipe.action === "SUPERLIKE",
      )
      .map((swipe) => {
        const match = activeMatchMap.get(
          swipe.targetUserId,
        );

        return {
          id: swipe.id,

          memberId: swipe.targetUserId,

          type: "SUPERLIKE",
          direction: "SENT",

          status: match
            ? "MATCHED"
            : "SENT",

          isMutual: swipe.isMutual,

          isMatched: Boolean(match),

          createdAt: swipe.created_at,

          matchedAt:
            match?.matched_at ?? null,
        };
      });

  // ========================================
  // STEP 9 - FORMAT ROSES
  // ========================================

  const formatRose = (
    rose: (typeof sentRoses)[number],
    direction: "SENT" | "RECEIVED",
  ): AdminMatchItem => {
    const memberId =
      direction === "SENT"
        ? rose.receiverId
        : rose.senderId;

    return {
      id: rose.id,
      memberId,

      type: "ROSE",
      direction,

      status: getUnlockStatus(
        rose.isUnlocked,
        rose.expiresAt,
        now,
      ),

      isMatched: isMemberMatched(memberId),

      targetType: rose.targetType,
      targetId: rose.targetId,

      requiredMessages:
        rose.requiredMessages,

      messagesSent:
        rose.messagesSent,

      isUnlocked:
        rose.isUnlocked,

      unlockedAt:
        rose.unlockedAt,

      expiresAt:
        rose.expiresAt,

      createdAt:
        rose.createdAt,
    };
  };

  const roseItems = sentRoses.map(
    (rose) => formatRose(rose, "SENT"),
  );

  const receivedRoseItems =
    receivedRoses.map(
      (rose) => formatRose(rose, "RECEIVED"),
    );

  // ========================================
  // STEP 10 - FORMAT COMPLIMENTS
  // ========================================

  const formatCompliment = (
    compliment:
      (typeof sentCompliments)[number],

    direction: "SENT" | "RECEIVED",
  ): AdminMatchItem => {
    const memberId =
      direction === "SENT"
        ? compliment.receiverId
        : compliment.senderId;

    return {
      id: compliment.id,
      memberId,

      type: "COMPLIMENT",
      direction,

      status: compliment.status,

      isMatched:
        isMemberMatched(memberId),

      targetType:
        compliment.targetType,

      targetId:
        compliment.targetId,

      createdAt:
        compliment.createdAt,
    };
  };

  const complimentItems =
    sentCompliments.map(
      (compliment) =>
        formatCompliment(
          compliment,
          "SENT",
        ),
    );

  const receivedComplimentItems =
    receivedCompliments.map(
      (compliment) =>
        formatCompliment(
          compliment,
          "RECEIVED",
        ),
    );

  // ========================================
  // STEP 11 - FORMAT GIFTS
  // ========================================

  const formatGift = (
    gift: (typeof sentGifts)[number],

    direction: "SENT" | "RECEIVED",
  ): AdminMatchItem => {
    const memberId =
      direction === "SENT"
        ? gift.receiverId
        : gift.senderId;

    return {
      id: gift.id,
      memberId,

      type: "GIFT",
      direction,

      status: getUnlockStatus(
        gift.isUnlocked,
        gift.expiresAt,
        now,
      ),

      isMatched:
        isMemberMatched(memberId),

      targetType:
        gift.targetType,

      targetId:
        gift.targetId,

      requiredMessages:
        gift.requiredMessages,

      messagesSent:
        gift.messagesSent,

      isUnlocked:
        gift.isUnlocked,

      unlockedAt:
        gift.unlockedAt,

      expiresAt:
        gift.expiresAt,

      createdAt:
        gift.createdAt,
    };
  };

  const sentGiftItems = sentGifts.map(
    (gift) => formatGift(gift, "SENT"),
  );

  const receivedGiftItems =
    receivedGifts.map(
      (gift) => formatGift(gift, "RECEIVED"),
    );

  // ========================================
  // STEP 12 - FORMAT INCOMING INTERACTIONS
  // ========================================

  const incomingSwipeItems: AdminMatchItem[] =
    receivedSwipes
      .filter(
        (swipe) =>
          !swipe.isMutual &&
          !isMemberMatched(swipe.swiperId),
      )
      .map((swipe) => ({
        id: swipe.id,

        memberId: swipe.swiperId,

        type:
          swipe.action === "SUPERLIKE"
            ? "SUPERLIKE"
            : "LIKE",

        direction: "RECEIVED",

        status: "PENDING",

        isMatched: false,
        isMutual: swipe.isMutual,

        createdAt: swipe.created_at,
      }));

  const incomingItems = sortByLatest([
    ...incomingSwipeItems,

    ...receivedRoseItems.filter(
      (item) =>
        item.status === "PENDING" &&
        !item.isMatched,
    ),

    ...receivedComplimentItems.filter(
      (item) =>
        item.status === "PENDING" &&
        !item.isMatched,
    ),

    ...receivedGiftItems.filter(
      (item) =>
        item.status === "PENDING" &&
        !item.isMatched,
    ),
  ]);

  // ========================================
  // STEP 13 - FORMAT EXPIRED INTERACTIONS
  // ========================================

  const expiredItems = sortByLatest([
    ...roseItems.filter(
      (item) => item.status === "EXPIRED",
    ),

    ...receivedRoseItems.filter(
      (item) => item.status === "EXPIRED",
    ),

    ...sentGiftItems.filter(
      (item) => item.status === "EXPIRED",
    ),

    ...receivedGiftItems.filter(
      (item) => item.status === "EXPIRED",
    ),

    ...complimentItems.filter(
      (item) => item.status === "EXPIRED",
    ),

    ...receivedComplimentItems.filter(
      (item) => item.status === "EXPIRED",
    ),
  ]);

  // ========================================
  // STEP 14 - FORMAT UNMATCHED USERS
  // ========================================

  const unmatchedItems: AdminMatchItem[] =
    allMatches
      .filter(
        (match) =>
          !match.is_active &&
          match.unmatched_at !== null,
      )
      .map((match) => {
        const memberId = getOtherMemberId(
          userId,
          match.user1Id,
          match.user2Id,
        );

        return {
          id: match.id,
          memberId,

          type: "UNMATCHED",
          direction: "MUTUAL",

          status: "UNMATCHED",

          isMatched: false,

          createdAt:
            match.unmatched_at ??
            match.matched_at,

          matchedAt:
            match.matched_at,

          lastMessageAt:
            match.last_message_at,

          unmatchedAt:
            match.unmatched_at,

          unmatchedBy:
            match.unmatched_by,

          unmatchReason:
            match.unmatch_reason,

          unmatchNote:
            match.unmatch_note,
        };
      });

  // ========================================
  // STEP 15 - ALL TAB COUNTS
  // ========================================

  const counts = {
    matchesCount:
      matchItems.length,

    likesCount:
      likeItems.length,

    rosesCount:
      roseItems.length,

    superlikesCount:
      superlikeItems.length,

    complimentsCount:
      complimentItems.length,

    incomingCount:
      incomingItems.length,

    expiredCount:
      expiredItems.length,

    unmatchedCount:
      unmatchedItems.length,
  };

  // ========================================
  // STEP 16 - ACTIVE MATCH SUMMARY
  // ========================================

  const summary = {
    activeMatches:
      matchItems.length,

    newMatches:
      matchItems.filter(
        (item) =>
          item.status === "MATCHED_NEW",
      ).length,

    chattingMatches:
      matchItems.filter(
        (item) =>
          item.status === "MATCHED_CHATTING",
      ).length,

    confirmedDates:
      matchItems.filter(
        (item) =>
          item.status === "DATE_CONFIRMED",
      ).length,
  };

  // ========================================
  // STEP 17 - SELECT SUB-TAB
  // ========================================

  let selectedItems: AdminMatchItem[] = [];

  switch (subType) {
    case "matches":
      selectedItems = matchItems;
      break;

    case "likes":
      selectedItems = likeItems;
      break;

    case "roses":
      selectedItems = roseItems;
      break;

    case "superlikes":
      selectedItems = superlikeItems;
      break;

    case "compliments":
      selectedItems = complimentItems;
      break;

    case "incoming":
      selectedItems = incomingItems;
      break;

    case "expired":
      selectedItems = expiredItems;
      break;

    case "unmatched":
      selectedItems = unmatchedItems;
      break;
  }

  // ========================================
  // STEP 18 - SEARCH BY MEMBER NAME
  // ========================================

  if (search?.trim()) {
    const memberIds = [
      ...new Set(
        selectedItems.map(
          (item) => item.memberId,
        ),
      ),
    ];

    const matchingUsers =
      await prisma.user.findMany({
        where: {
          id: {
            in: memberIds,
          },

          full_name: {
            contains: search.trim(),
            mode: "insensitive",
          },
        },

        select: {
          id: true,
        },
      });

    const matchingUserIds = new Set(
      matchingUsers.map(
        (member) => member.id,
      ),
    );

    selectedItems =
      selectedItems.filter(
        (item) =>
          matchingUserIds.has(item.memberId),
      );
  }

  // ========================================
  // STEP 19 - SORT AND PAGINATION
  // ========================================

  sortByLatest(selectedItems);

  const totalItems =
    selectedItems.length;

  const totalPages =
    Math.ceil(totalItems / limit);

  const paginatedItems =
    selectedItems.slice(
      skip,
      skip + limit,
    );

  // ========================================
  // STEP 20 - FETCH MEMBER AND CHAT DETAILS
  // ========================================

  const memberIds = [
    ...new Set(
      paginatedItems.map(
        (item) => item.memberId,
      ),
    ),
  ];

  const [
    memberMap,
    conversationMap,
  ] = await Promise.all([
    getMembersMap(memberIds, now),

    getConversationMap(
      userId,
      memberIds,
    ),
  ]);

  // ========================================
  // STEP 21 - FORMAT FINAL ITEMS
  // ========================================

  const items = paginatedItems.map(
    (item) => {
      const member =
        memberMap.get(item.memberId);

      const conversation =
        conversationMap.get(item.memberId);

      const match =
        activeMatchMap.get(item.memberId);

      return {
        ...item,

        member: member ?? null,

        isMatched:
          item.isMatched ??
          Boolean(match),

        matchedAt:
          item.matchedAt ??
          match?.matched_at ??
          null,

        conversationId:
          conversation?.conversationId ??
          null,

        hasConversation:
          Boolean(conversation),

        hasMessages:
          conversation?.hasMessages ??
          false,

        lastMessageAt:
          conversation?.lastMessageAt ??
          item.lastMessageAt ??
          null,
      };
    },
  );

  // ========================================
  // STEP 22 - FINAL RESPONSE
  // ========================================

  return {
    id: user.id,

    fullName: user.full_name,

    type: "matches",

    subType,

    counts,

    summary,

    items,

    pagination: {
      page,
      limit,
      totalItems,
      totalPages,

      hasNextPage:
        page < totalPages,

      hasPreviousPage:
        page > 1,
    },
  };
};