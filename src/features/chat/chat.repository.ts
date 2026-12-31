// src/modules/chat/chat.repository.ts

import { MessageType, Prisma } from "@prisma/client";
import { prisma } from "../../prisma/prismaClient";
import { ConversationFilter, MessageFilterType } from "./chat.types";
import { presenceService } from "./presence/presence.service";
import { getSeatCapacity, getTicketTotalsByDate } from "../event-partner/events/event.details.helper";

const confirmedDateFilter: Prisma.ChatMessageWhereInput = {
  OR: [
    { messageType: MessageType.DATE_CONFIRMED },
    {
      messageType: MessageType.DATE_INVITE,
      metadata: { path: ["status"], equals: "APPROVED" },
    },
  ],
};

const formatEventSchedule = (date: {
  startDateTime: Date;
  endDateTime: Date | null;
  timezone: string;
}) => {
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  };
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: date.timezone });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    formatter = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  }
  const parts = (value: Date) => Object.fromEntries(
    formatter.formatToParts(value).map(({ type, value }) => [type, value]),
  );
  const start = parts(date.startDateTime);
  const end = date.endDateTime ? parts(date.endDateTime) : null;
  return {
    eventDate: `${start.year}-${start.month}-${start.day}T00:00:00.000Z`,
    startTime: `${start.hour}:${start.minute}`,
    endTime: end ? `${end.hour}:${end.minute}` : null,
  };
};

export const calculateAge = (birthDate: Date | null): number | null => {
  if (!birthDate) {
    return null;
  }

  const today = new Date();

  let age = today.getFullYear() - birthDate.getFullYear();

  const month = today.getMonth() - birthDate.getMonth();

  if (month < 0 || (month === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return age;
};

export const chatRepository = {
  /**
   * Find conversation between two users.
   */
  async findConversationBetweenUsers(userId: string, targetUserId: string) {
    return prisma.conversation.findFirst({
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
                userId: targetUserId,
              },
            },
          },
        ],
      },

      include: {
        participants: {
          select: {
            id: true,
            userId: true,
            joinedAt: true,
            lastReadAt: true,
          },
        },
      },
    });
  },

  /**
   * Create a new conversation.
   */
  async createConversation(userId: string, targetUserId: string) {
    return prisma.conversation.create({
      data: {
        participants: {
          create: [
            {
              userId,
            },
            {
              userId: targetUserId,
            },
          ],
        },
      },

      include: {
        participants: {
          select: {
            id: true,
            userId: true,
            joinedAt: true,
            lastReadAt: true,
          },
        },
      },
    });
  },

  /**
   * Check whether user belongs to conversation.
   */
  async findParticipant(conversationId: string, userId: string) {
    return prisma.conversationParticipant.findUnique({
      where: {
        conversationId_userId: {
          conversationId,
          userId,
        },
      },
      include: {
        user: {
          select: {
            id: true,
            full_name: true,
          },
        },
      },
    });
  },

  /**
   * Get user's conversations.
   */
  // async findUserConversations(
  //   userId: string,
  //   cursor?: string,
  //   limit = 20,
  //   type: ConversationFilter = "all",
  // ) {
  //   const conversations = await prisma.conversation.findMany({
  //     where: {
  //       participants: {
  //         some: {
  //           userId,
  //         },
  //       },
  //     },

  //     orderBy: {
  //       updatedAt: "desc",
  //     },

  //     take: limit + 1,

  //     ...(cursor
  //       ? {
  //         skip: 1,
  //         cursor: {
  //           id: cursor,
  //         },
  //       }
  //       : {}),

  //     include: {
  //       participants: {
  //         where: {
  //           deletedAt: null,
  //         },

  //         include: {
  //           user: {
  //             select: {
  //               id: true,
  //               full_name: true,
  //               birth_date: true,

  //               photos: {
  //                 where: {
  //                   is_primary: true,
  //                 },

  //                 take: 1,

  //                 select: {
  //                   id: true,
  //                   media_url: true,
  //                   media_type: true,
  //                 },
  //               },
  //             },
  //           },
  //         },
  //       },

  //       messages: {
  //         orderBy: {
  //           createdAt: "desc",
  //         },

  //         take: 1,

  //         select: {
  //           id: true,
  //           senderId: true,
  //           content: true,
  //           messageType: true,
  //           mediaUrl: true,
  //           createdAt: true,
  //           deliveredAt: true,
  //           readAt: true,
  //         },
  //       },
  //     },
  //   });

  //   // --------------------------------------------------
  //   // Get all other users from conversations
  //   // --------------------------------------------------

  //   const candidateIds = conversations
  //     .map((conversation) => {
  //       const otherParticipant = conversation.participants.find(
  //         (participant) => participant.userId !== userId,
  //       );

  //       return otherParticipant?.userId;
  //     })
  //     .filter((id): id is string => Boolean(id));

  //   // --------------------------------------------------
  //   // Get match scores
  //   // --------------------------------------------------

  //   const matchScores = await prisma.userCompatibility.findMany({
  //     where: {
  //       userId,

  //       targetUserId: {
  //         in: candidateIds,
  //       },
  //     },

  //     select: {
  //       targetUserId: true,
  //       score: true,
  //       percentage: true,
  //     },
  //   });

  //   // --------------------------------------------------
  //   // Convert match scores into Map
  //   // --------------------------------------------------

  //   const matchScoreMap = new Map(
  //     matchScores.map((item) => [
  //       item.targetUserId,
  //       {
  //         score: item.score,
  //         percentage: item.percentage,
  //       },
  //     ]),
  //   );

  //   // --------------------------------------------------
  //   // Convert DB result into chat-list response
  //   // --------------------------------------------------

  //   const result = await Promise.all(
  //     conversations.map(async (conversation) => {
  //       const currentParticipant =
  //         conversation.participants.find(
  //           (participant) =>
  //             participant.userId === userId,
  //         );

  //       const otherParticipant =
  //         conversation.participants.find(
  //           (participant) =>
  //             participant.userId !== userId,
  //         );

  //       if (!currentParticipant || !otherParticipant) {
  //         return null;
  //       }

  //       // --------------------------------------------------
  //       // Unread messages
  //       // --------------------------------------------------

  //       const unreadCount =
  //         await prisma.chatMessage.count({
  //           where: {
  //             conversationId: conversation.id,

  //             senderId: {
  //               not: userId,
  //             },

  //             readAt: null,

  //             ...(currentParticipant.lastReadAt
  //               ? {
  //                 createdAt: {
  //                   gt: currentParticipant.lastReadAt,
  //                 },
  //               }
  //               : {}),
  //           },
  //         });

  //       const otherUser =
  //         otherParticipant.user;

  //       const compatibility =
  //         matchScoreMap.get(otherUser.id);

  //       return {
  //         conversationId: conversation.id,

  //         user: {
  //           id: otherUser.id,
  //           fullName: otherUser.full_name,

  //           age: calculateAge(
  //             otherUser.birth_date,
  //           ),

  //           profilePhoto:
  //             otherUser.photos[0]?.media_url ??
  //             null,

  //           matchPercentage:
  //             compatibility?.percentage ?? 0,

  //           trustPercentage: 85,

  //           isOnline: true,
  //         },

  //         lastMessage:
  //           conversation.messages[0] ?? null,

  //         unreadCount,

  //         updatedAt: conversation.updatedAt,
  //       };
  //     }),
  //   );

  //   return result.filter(Boolean);
  // },

  async findUserConversations(
    userId: string,
    cursor?: string,
    limit = 20,
    type: ConversationFilter = "all",
  ) {
    // --------------------------------------------------
    // 1. Get current user's location
    // --------------------------------------------------

    let nearbyUserIds: string[] = [];
    let onlineUserIds: string[] = [];

    if (type === "nearby") {
      const currentUserProfile = await prisma.userProfile.findUnique({
        where: {
          user_id: userId,
        },
        select: {
          latitude: true,
          longitude: true,
        },
      });

      if (
        currentUserProfile?.latitude == null ||
        currentUserProfile?.longitude == null
      ) {
        return [];
      }

      // 10 KM radius
      const nearbyUsers = await prisma.$queryRaw<{ user_id: string }[]>`
        SELECT up.user_id
        FROM user_profiles up
        WHERE
          up.user_id <> ${userId}::uuid
          AND up.location IS NOT NULL
          AND ST_DWithin(
            up.location,
            ST_SetSRID(
              ST_MakePoint(
                ${Number(currentUserProfile.longitude)},
                ${Number(currentUserProfile.latitude)}
              ),
              4326
            )::geography,
            25000
          )
      `;

      nearbyUserIds = nearbyUsers.map((user) => user.user_id);

      if (nearbyUserIds.length === 0) {
        return [];
      }
    }

    // --------------------------------------------------
    // 2. Build conversation WHERE condition
    // --------------------------------------------------

    const where: Prisma.ConversationWhereInput = {
      AND: [
        // Current user must not have deleted or cleared chat
        {
          participants: {
            some: {
              userId,
              deletedAt: null,
              clearedAt: null,
            },
          },
        },

        // Other participant only needs to exist
        {
          participants: {
            some: {
              userId: {
                not: userId,
              },
            },
          },
        },
      ],
    };

    // --------------------------------------------------
    // 3. Nearby filter
    // --------------------------------------------------

    // ============================================
    // NEARBY CONVERSATION FILTER
    // ============================================

    if (type === "nearby") {
      where.AND = [
        {
          participants: {
            some: {
              userId,
              deletedAt: null,
              clearedAt: null,
            },
          },
        },
        {
          participants: {
            some: {
              userId: {
                in: nearbyUserIds,
              },
              deletedAt: null,
            },
          },
        },
      ];
    }

    // --------------------------------------------------
    // 4. Date Invite filter
    // --------------------------------------------------

    if (type === "date_invite") {
      where.messages = {
        some: {
          ...confirmedDateFilter,
          deletedAt: null,
        },
      };
    }

    // --------------------------------------------------
    // 5. Gift filter
    // --------------------------------------------------

    if (type === "gift") {
      where.messages = {
        some: {
          messageType: MessageType.GIFT,
          deletedAt: null,
          deletions: {
            none: {
              userId,
            },
          },
        },
      };
    }

    // --------------------------------------------------
    // 6. Unread filter
    // --------------------------------------------------

    if (type === "unread") {
      where.messages = {
        some: {
          senderId: {
            not: userId,
          },
          readAt: null,
          deletedAt: null,
        },
      };
    }

    // --------------------------------------------------
    // 7. Get conversations
    // --------------------------------------------------

    // ============================================
    // GET ALL ONLINE USER IDS FOR ONLINE FILTER
    // ============================================

    if (type === "online") {
      const eligibleConversations = await prisma.conversation.findMany({
        where: {
          participants: {
            some: {
              userId,
              deletedAt: null,
              clearedAt: null,
            },
          },
        },

        select: {
          participants: {
            where: {
              deletedAt: null,
              userId: {
                not: userId,
              },
            },
            select: {
              userId: true,
            },
          },
        },
      });

      const otherUserIds = [
        ...new Set(
          eligibleConversations.flatMap((conversation) =>
            conversation.participants.map((participant) => participant.userId),
          ),
        ),
      ];

      const presence =
        otherUserIds.length > 0
          ? await presenceService.getUsersPresence({
              userIds: otherUserIds,
            })
          : [];

      onlineUserIds = presence
        .filter((item) => item.isOnline === true)
        .map((item) => item.userId);

      if (onlineUserIds.length === 0) {
        return [];
      }

      where.AND = [
        {
          participants: {
            some: {
              userId,
              deletedAt: null,
              clearedAt: null,
            },
          },
        },
        {
          participants: {
            some: {
              userId: {
                in: onlineUserIds,
              },
              deletedAt: null,
            },
          },
        },
      ];
    }

    const conversations = await prisma.conversation.findMany({
      where,

      orderBy: {
        updatedAt: "desc",
      },

      // IMPORTANT:
      // Service will handle pagination.
      // Repository returns limit + 1.
      take: limit + 1,

      ...(cursor
        ? {
            skip: 1,
            cursor: {
              id: cursor,
            },
          }
        : {}),

      include: {
        // --------------------------------------------------
        // Participants
        // --------------------------------------------------

        participants: {
          // where: {
          //   deletedAt: null,
          // },

          include: {
            user: {
              select: {
                id: true,
                full_name: true,
                birth_date: true,
                blockedUsers: {
                  where: { blockedId: userId },
                  select: { id: true },
                },
                blockedBy: {
                  where: { blockerId: userId },
                  select: { id: true },
                },

                photos: {
                  where: {
                    is_primary: true,
                  },

                  take: 1,

                  select: {
                    id: true,
                    media_url: true,
                    media_type: true,
                  },
                },
              },
            },
          },
        },

        // --------------------------------------------------
        // Latest message
        // --------------------------------------------------

        messages: {
          where: {
            deletedAt: null,
            deletions: {
              none: {
                userId,
              },
            },
          },

          orderBy: {
            createdAt: "desc",
          },

          take: 1,

          select: {
            id: true,
            senderId: true,
            content: true,
            messageType: true,
            mediaUrl: true,
            createdAt: true,
            deliveredAt: true,
            readAt: true,
          },
        },
      },
    });

    // --------------------------------------------------
    // 8. Get other participant IDs
    // --------------------------------------------------

    const candidateIds = conversations
      .map((conversation) => {
        const otherParticipant = conversation.participants.find(
          (participant) => participant.userId !== userId,
        );

        return otherParticipant?.userId;
      })
      .filter((id): id is string => Boolean(id));

    // --------------------------------------------------
    // 8.1 Get presence from Redis
    // --------------------------------------------------

    const userPresence =
      candidateIds.length > 0
        ? await presenceService.getUsersPresence({
            userIds: candidateIds,
          })
        : [];

    // --------------------------------------------------
    // 8.2 Convert presence into Map
    // --------------------------------------------------

    const presenceMap = new Map(
      userPresence.map((item) => [
        item.userId,
        {
          isOnline: item.isOnline,
          lastSeenAt: item.lastSeenAt,
        },
      ]),
    );

    // --------------------------------------------------
    // 8.3 ONLINE FILTER
    // --------------------------------------------------
    const filteredConversations = conversations;

    // let filteredConversations = conversations;

    // if (type === "online") {
    //   filteredConversations = conversations.filter((conversation) => {
    //     const otherParticipant = conversation.participants.find(
    //       (participant) => participant.userId !== userId,
    //     );

    //     if (!otherParticipant) {
    //       return false;
    //     }

    //     const presence = presenceMap.get(otherParticipant.userId);

    //     return presence?.isOnline === true;
    //   });
    // }
    // --------------------------------------------------
    // 9. Get compatibility scores
    // --------------------------------------------------

    const matchScores =
      candidateIds.length > 0
        ? await prisma.userCompatibility.findMany({
            where: {
              userId,

              targetUserId: {
                in: candidateIds,
              },
            },

            select: {
              targetUserId: true,
              score: true,
              percentage: true,
            },
          })
        : [];

    // --------------------------------------------------
    // 10. Convert scores into Map
    // --------------------------------------------------

    const matchScoreMap = new Map(
      matchScores.map((item) => [
        item.targetUserId,
        {
          score: item.score,
          percentage: item.percentage,
        },
      ]),
    );

    // ==================================================
    // 13. GET GIFT / ROSE PROGRESS
    // ==================================================

    const conversationIds = conversations.map(
      (conversation) => conversation.id,
    );

    // --------------------------------------------------
    // 13.1 Get all active gifts
    // --------------------------------------------------

    const giftProgress =
      candidateIds.length > 0
        ? await prisma.userGift.findMany({
            where: {
              // Gift sent by current user OR
              // received by current user
              OR: [
                {
                  senderId: userId,
                  receiverId: {
                    in: candidateIds,
                  },
                },
                {
                  receiverId: userId,
                  senderId: {
                    in: candidateIds,
                  },
                },
              ],

              // Only pending gifts
              isUnlocked: false,

              chatMessage: {
                is: {
                  deletions: {
                    none: { userId },
                  },
                },
              },

              // Only non-expired gifts
              expiresAt: {
                gt: new Date(),
              },
            },

            // VERY IMPORTANT
            // Oldest gift first
            orderBy: {
              createdAt: "asc",
            },

            select: {
              id: true,
              senderId: true,
              receiverId: true,
              giftName: true,
              requiredMessages: true,
              messagesSent: true,
              isUnlocked: true,
              expiresAt: true,
              createdAt: true,

              chatMessage: {
                select: {
                  conversationId: true,
                },
              },
            },
          })
        : [];

    // --------------------------------------------------
    // 13.2 Get active locked roses
    // --------------------------------------------------

    const roseProgress =
      candidateIds.length > 0
        ? await prisma.userRose.findMany({
            where: {
              // Rose sent by current user OR received by current user
              OR: [
                {
                  senderId: userId,
                  receiverId: {
                    in: candidateIds,
                  },
                },
                {
                  receiverId: userId,
                  senderId: {
                    in: candidateIds,
                  },
                },
              ],

              // Only pending roses
              isUnlocked: false,

              chatMessage: {
                is: {
                  deletions: {
                    none: { userId },
                  },
                },
              },

              // Only non-expired roses (combine with the first OR using AND)
              AND: [
                {
                  OR: [
                    {
                      expiresAt: null,
                    },
                    {
                      expiresAt: {
                        gt: new Date(),
                      },
                    },
                  ],
                },
              ],
            },

            // Oldest Rose first
            orderBy: {
              createdAt: "asc",
            },

            select: {
              id: true,
              senderId: true,
              receiverId: true,
              requiredMessages: true,
              messagesSent: true,
              isUnlocked: true,
              expiresAt: true,
              createdAt: true,

              chatMessage: {
                select: {
                  conversationId: true,
                },
              },
            },
          })
        : [];

    // ==================================================
    // 14. BUILD PROGRESS MAP
    // ==================================================

    const progressMap = new Map<
      string,
      {
        current: number;
        target: number;
        percentage: number;
        label: string;
        type: "GIFT" | "ROSE";
        giftName: string | null;
        expiresAt: Date | null;
        createdAt: Date;
      }
    >();

    // --------------------------------------------------
    // Sequential Gift progress
    // --------------------------------------------------

    for (const gift of giftProgress) {
      // ------------------------------------------------
      // Gift must have a ChatMessage / conversation
      // ------------------------------------------------

      const conversationId = gift.chatMessage?.conversationId;

      if (!conversationId) {
        continue;
      }

      // ------------------------------------------------
      // If this conversation already has a pending gift,
      // skip newer gifts.
      //
      // Because giftProgress is ordered by
      // UserGift.createdAt ASC, the first one is
      // always the oldest pending gift.
      // ------------------------------------------------

      const existingProgress = progressMap.get(conversationId);

      if (existingProgress && existingProgress.createdAt <= gift.createdAt) {
        continue;
      }

      // ------------------------------------------------
      // Safety check
      // ------------------------------------------------

      if (gift.isUnlocked) {
        continue;
      }

      // ------------------------------------------------
      // Safety check for completed gift
      //
      // If messagesSent has already reached target,
      // this gift should be unlocked by your message
      // sending logic.
      // ------------------------------------------------

      if (gift.messagesSent >= gift.requiredMessages) {
        continue;
      }

      // ------------------------------------------------
      // Calculate progress
      // ------------------------------------------------

      const current = Math.min(gift.messagesSent, gift.requiredMessages);

      const target = gift.requiredMessages;

      const percentage =
        target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

      // ------------------------------------------------
      // Set active progress
      // ------------------------------------------------

      progressMap.set(conversationId, {
        current,
        target,
        percentage,
        label: `${current}/${target} for ${gift.giftName}`,
        type: "GIFT",
        giftName: gift.giftName,
        expiresAt: gift.expiresAt,
        createdAt: gift.createdAt,
      });
    }

    // --------------------------------------------------
    // 14.2 Add Rose progress
    // --------------------------------------------------

    for (const rose of roseProgress) {
      // ------------------------------------------------
      // Rose must have a ChatMessage / conversation
      // ------------------------------------------------

      const conversationId = rose.chatMessage?.conversationId;

      if (!conversationId) {
        continue;
      }

      // ------------------------------------------------
      // If this conversation already has a Gift progress,
      // keep Gift progress.
      // ------------------------------------------------

      const existingProgress = progressMap.get(conversationId);

      if (existingProgress && existingProgress.createdAt <= rose.createdAt) {
        continue;
      }
      // ------------------------------------------------
      // Safety check
      // ------------------------------------------------

      if (rose.isUnlocked) {
        continue;
      }

      // ------------------------------------------------
      // If completed, it should be unlocked
      // by message sending logic.
      // ------------------------------------------------

      if (rose.messagesSent >= rose.requiredMessages) {
        continue;
      }

      // ------------------------------------------------
      // Calculate progress
      // ------------------------------------------------

      const current = Math.min(rose.messagesSent, rose.requiredMessages);

      const target = rose.requiredMessages;

      const percentage =
        target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

      // ------------------------------------------------
      // Set Rose progress
      // ------------------------------------------------

      progressMap.set(conversationId, {
        current,
        target,
        percentage,
        label: `${current}/${target} for Rose`,
        type: "ROSE",
        giftName: null,
        expiresAt: rose.expiresAt,
        createdAt: rose.createdAt,
      });
    }

    // --------------------------------------------------
    // 15. Convert conversations
    // --------------------------------------------------

    const result = await Promise.all(
      filteredConversations.map(async (conversation) => {
        const currentParticipant = conversation.participants.find(
          (participant) => participant.userId === userId,
        );

        const otherParticipant = conversation.participants.find(
          (participant) => participant.userId !== userId,
        );

        if (!currentParticipant || !otherParticipant) {
          return null;
        }

        // --------------------------------------------------
        // 12. Unread count
        // --------------------------------------------------

        const unreadCount = await prisma.chatMessage.count({
          where: {
            conversationId: conversation.id,
            senderId: { not: userId },
            readAt: null,
            deletedAt: null,
            deletions: {
              none: {
                userId,
              },
            },
            ...(currentParticipant.lastReadAt
              ? {
                  createdAt: {
                    gt: currentParticipant.lastReadAt,
                  },
                }
              : {}),
          },
        });

        // --------------------------------------------------
        // 16. Other user
        // --------------------------------------------------

        const otherUser = otherParticipant.user;

        const compatibility = matchScoreMap.get(otherUser.id);

        // --------------------------------------------------
        // 17. Final response
        // --------------------------------------------------

        const presence = presenceMap.get(otherUser.id);

        // --------------------------------------------------
        // Progress
        // --------------------------------------------------

        const progressData = progressMap.get(conversation.id);

        const progress = progressData
          ? {
              current: progressData.current,
              target: progressData.target,
              percentage: progressData.percentage,
              label: progressData.label,
              type: progressData.type,
              giftName: progressData.giftName,
              expiresAt: progressData.expiresAt,
            }
          : null;
        // --------------------------------------------------
        // 18. Latest message - Chat list display content
        // --------------------------------------------------

        const lastMessage = (() => {
          const message = conversation.messages[0];

          if (!message) {
            return null;
          }

          let displayContent = message.content;

          switch (message.messageType) {
            case MessageType.IMAGE:
              displayContent = message.content
                ? `📷 ${message.content}`
                : "📷 Photo";
              break;

            case MessageType.VIDEO:
              displayContent = message.content
                ? `🎥 ${message.content}`
                : "🎥 Video";
              break;

            case MessageType.TEXT:
              displayContent = message.content ?? "";
              break;

            case MessageType.AUDIO:
              displayContent = message.content
                ? `🎵 ${message.content}`
                : "🎵 Audio";
              break;

            case MessageType.FILE:
              displayContent = message.content
                ? `📎 ${message.content}`
                : "📎 File";
              break;

            case MessageType.CONTACT:
              displayContent = message.content
                ? `👤 ${message.content}`
                : "👤 Contact";
              break;

            case MessageType.LOCATION:
              displayContent = message.content
                ? `📍 ${message.content}`
                : "📍 Location";
              break;

            case MessageType.GIFT:
              displayContent =
                message.senderId === userId
                  ? "🎁 You sent a gift"
                  : "🎁 You received a gift";
              break;

            case MessageType.ROSE:
              displayContent =
                message.senderId === userId
                  ? "🌹 You sent a Rose"
                  : "🌹 You received a Rose";
              break;

            case MessageType.GIF:
              displayContent =
                message.senderId === userId
                  ? "🎬 You sent a GIF"
                  : "🎬 You received a GIF";
              break;

            case MessageType.COMPLIMENT:
              displayContent =
                message.senderId === userId
                  ? "💬 You sent a compliment"
                  : "💬 You received a compliment";
              break;

            case MessageType.ENGAGEMENT:
              displayContent =
                message.senderId === userId
                  ? "✨ You sent a special interaction"
                  : "✨ You received a special interaction";
              break;

            case MessageType.DATE_INVITE:
              displayContent =
                message.senderId === userId
                  ? "📅 You sent a date invite"
                  : "📅 You received a date invite";
              break;

            case MessageType.DATE_CONFIRMED:
              displayContent = "✅ Date confirmed";
              break;

            case MessageType.DATE_CANCELLED:
              displayContent = "❌ Date cancelled";
              break;

            case MessageType.EVENT_INVITE:
              displayContent =
                message.senderId === userId
                  ? "📅 You sent an event invite"
                  : "📅 You received an event invite";
              break;

            case MessageType.EVENT_CONFIRM:
              displayContent = "✅ Event confirmed";
              break;

            case MessageType.EVENT_CANCEL:
              displayContent = "❌ Event cancelled";
              break;

            case MessageType.SYSTEM:
              displayContent = "ℹ️ System message";
              break;

            default:
              displayContent = message.content ?? "New message";
              break;
          }

          return {
            ...message,
            content: displayContent,
          };
        })();

        // --------------------------------------------------
        // Final response
        // --------------------------------------------------

        return {
          conversationId: conversation.id,
          user: {
            id: otherUser.id,
            fullName: otherUser.full_name,
            isBlocked:
              otherUser.blockedUsers.length > 0 || otherUser.blockedBy.length > 0,
            isBlockedByUser: otherUser.blockedUsers.length > 0,
            isBlockedByMe: otherUser.blockedBy.length > 0,
            age: calculateAge(otherUser.birth_date),
            profilePhoto: otherUser.photos[0]?.media_url ?? null,
            matchPercentage: compatibility?.percentage ?? 0,
            trustPercentage: 85,
            isOnline: presence?.isOnline ?? false,
            lastSeenAt: presence?.lastSeenAt ?? null,
          },
          lastMessage,
          unreadCount,
          progress,
          updatedAt: conversation.updatedAt,
        };
      }),
    );

    // --------------------------------------------------
    // 15. Return plain array
    // --------------------------------------------------

    return result.filter(
      (item): item is NonNullable<typeof item> => item !== null,
    );
  },
  /**
   * Get messages using cursor pagination.
   */
  async findMessages(
    conversationId: string,
    userId: string,
    cursor?: string,
    limit = 30,
    type: MessageFilterType = "all",
  ) {
    // =========================================================
    // MESSAGE TYPE FILTER
    // =========================================================

    const messageTypeFilter =
      type === "all"
        ? {}
        : type === "date"
          ? {
              messageType: {
                in: [
                  MessageType.DATE_CONFIRMED,
                  MessageType.DATE_CANCELLED,
                  MessageType.DATE_INVITE,
                ],
              },
            }
          : type === "event"
            ? {
                messageType: {
                  in: [
                    MessageType.EVENT_INVITE,
                    MessageType.EVENT_CONFIRM,
                    MessageType.EVENT_CANCEL,
                  ],
                },
              }
            : {
                messageType: type.toUpperCase() as MessageType,
              };

    // =========================================================
    // GET MESSAGES
    // =========================================================

    const messages = await prisma.chatMessage.findMany({
      where: {
        conversationId,

        deletedAt: null,

        // Clear chat deletion for this user
        deletions: {
          none: {
            userId,
          },
        },

        ...messageTypeFilter,
      },

      orderBy: {
        createdAt: "desc",
      },

      take: limit + 1,

      ...(cursor
        ? {
            skip: 1,
            cursor: {
              id: cursor,
            },
          }
        : {}),

      select: {
        // =====================================================
        // BASIC MESSAGE DATA
        // =====================================================

        id: true,
        conversationId: true,
        senderId: true,

        content: true,
        messageType: true,
        mediaUrl: true,
        metadata: true,

        createdAt: true,
        deliveredAt: true,
        readAt: true,

        // =====================================================
        // SPECIAL IDS
        // =====================================================

        roseId: true,
        complimentId: true,
        giftId: true,
        eventId: true,
        datePlanId: true,

        // =====================================================
        // ROSE
        // =====================================================

        rose: {
          select: {
            id: true,
            senderId: true,
            receiverId: true,
            targetType: true,
            targetId: true,
            requiredMessages: true,
            messagesSent: true,
            isUnlocked: true,
            unlockedAt: true,
            expiresAt: true,
          },
        },

        // =====================================================
        // GIFT
        // =====================================================

        gift: {
          select: {
            id: true,
            senderId: true,
            receiverId: true,

            giftId: true,
            giftName: true,
            pricePaid: true,
            message: true,

            targetType: true,
            targetId: true,

            requiredMessages: true,
            messagesSent: true,

            isUnlocked: true,
            unlockedAt: true,
            expiresAt: true,

            gift: {
              select: {
                id: true,
                categoryId: true,
                image: true,
                name: true,
                coinCost: true,
                triggerLine: true,
                receiverLine: true,
                isLive: true,

                category: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
          },
        },

        // =====================================================
        // COMPLIMENT
        // =====================================================

        compliment: {
          select: {
            id: true,
            senderId: true,
            receiverId: true,

            targetType: true,
            targetId: true,

            ideaId: true,
            message: true,
            status: true,

            createdAt: true,
            updatedAt: true,
          },
        },

        // =====================================================
        // EVENT
        // =====================================================

        event: {
          select: {
            id: true,

            eventDurationType: true,
            businessDetails: {
              select: {
                legalName: true,
                gstVerificationStatus: true,
                registrationDocuments: {
                  where: {
                    documentType: { in: ["CIN", "LLPIN", "UDYAM"] },
                    status: "VERIFIED",
                  },
                  select: { id: true },
                  take: 1,
                },
              },
            },
            menCapacity: true,
            womenCapacity: true,
            totalCapacity: true,
            priceType: true,
            coupleCapacity: true,
            coupleEntryPrice: true,
            otherEntryPrice: true,
            title: true,
            category: { select: { label: true } },
            dates: {
              where: { status: { not: "CANCELLED" } },
              orderBy: [{ isPrimary: "desc" }, { startDateTime: "asc" }],
              take: 1,
              select: {
                id: true, startDateTime: true, endDateTime: true, timezone: true,
                totalGuestCapacity: true,
                ticketInventories: {
                  select: { ticketType: true, totalCapacity: true, reservedQuantity: true, isActive: true },
                },
              },
            },
            venue: { select: { venueName: true, fullAddress: true, tags: true } },

            menEntryPrice: true,
            womenEntryPrice: true,
            otherCapacity: true,

            menDiscountedPrice: true,
            womenDiscountedPrice: true,
            otherDiscountedPrice: true,

            photos: {
              where: { photoType: "EVENT" },
              orderBy: { sortOrder: "asc" },
              take: 1,
              select: { photoUrl: true },
            },
            // =========================================
            // CURRENT USER EVENT BOOKING
            // =========================================
            bookings: {
              where: {
                userId: userId,

                // Consider event booked only after confirmation
                status: "CONFIRMED",
              },

              select: {
                id: true,
              },

              take: 1,
            },
          },
        },

        // =====================================================
        // DATE PLAN
        // =====================================================

        datePlan: {
          select: {
            id: true,

            userId: true,

            // =================================================
            // STEP 1
            // =================================================

            activityId: true,
            title: true,
            quickTitleId: true,
            note: true,
            photoUrl: true,

            // =================================================
            // STEP 2
            // =================================================

            venueName: true,
            venueAddress: true,
            venueLat: true,
            venueLng: true,

            // =================================================
            // STEP 3
            // =================================================

            duration: true,
            whoPaysId: true,
            participantLimit: true,
            joinRequestGenderId: true,
            visibilityId: true,

            status: true,
            eventDateTime: true,
            expiresAt: true,

            createdAt: true,
            updatedAt: true,

            // =================================================
            // ACTIVITY
            // =================================================

            activity: {
              select: {
                id: true,
                type: true,
                label: true,
                value: true,
                icon: true,
              },
            },

            // =================================================
            // QUICK TITLE
            // =================================================

            quickTitle: {
              select: {
                id: true,
                type: true,
                label: true,
                value: true,
                icon: true,
              },
            },

            // =================================================
            // WHO PAYS
            // =================================================

            whoPays: {
              select: {
                id: true,
                type: true,
                label: true,
                value: true,
                icon: true,
              },
            },

            // =================================================
            // JOIN REQUEST GENDER
            // =================================================

            joinRequestGender: {
              select: {
                id: true,
                type: true,
                label: true,
                value: true,
                icon: true,
              },
            },

            // =================================================
            // VISIBILITY
            // =================================================

            visibility: {
              select: {
                id: true,
                type: true,
                label: true,
                value: true,
                icon: true,
              },
            },

            // =================================================
            // ONLY CURRENT LOGGED-IN USER'S REQUEST
            // =================================================

            requests: {
              where: {
                requesterId: userId,
              },

              select: {
                status: true,
              },

              take: 1,
            },
          },
        },
      },
    });

    // =========================================================
    // FORMAT RESPONSE
    // =========================================================

    const dateIds = messages.flatMap(message => message.event?.dates.map(date => date.id) ?? []);
    const ticketTotals = await getTicketTotalsByDate([...new Set(dateIds)]);
    const formattedMessages = messages.map((message) => {
      // =======================================================
      // DATE PLAN
      // =======================================================

      let formattedDatePlan = null;

      if (message.datePlan) {
        const { requests, ...datePlanData } = message.datePlan;

        // If current user has at least one request,
        // then user has already requested this plan.
        const is_already_requested = requests.length > 0;

        const inviteStatus = message.messageType === MessageType.DATE_INVITE
          ? (message.metadata as Prisma.JsonObject | null)?.status
          : undefined;

        formattedDatePlan = {
          ...datePlanData,
          status:
            inviteStatus === "APPROVED" || inviteStatus === "REQUEST_CLOSED"
              ? inviteStatus
              : requests[0]?.status === "APPROVED"
              ? "APPROVED"
              : datePlanData.status === "BOOKED" && datePlanData.userId !== userId
                ? "REQUEST_CLOSED"
                : datePlanData.status,
          is_already_requested,
        };
      }

      // =======================================================
      // EVENT
      // =======================================================

      let formattedEvent = null;

      if (message.event) {
        const {
          bookings, category, dates, venue, photos, eventDurationType, businessDetails,
          totalCapacity, priceType, coupleCapacity, coupleEntryPrice, otherEntryPrice,
          ...eventData
        } = message.event;
        const date = dates[0];
        const schedule = date ? formatEventSchedule(date) : null;
        const totals = date && ticketTotals.get(date.id);
        const ticketsBooked = totals?.tickets ?? 0;
        const menBooked = totals?.men ?? 0;
        const womenBooked = totals?.women ?? 0;
        const percentage = (count: number) =>
          ticketsBooked ? Number(((count / ticketsBooked) * 100).toFixed(2)) : 0;
        const capacity = date
          ? getSeatCapacity(message.event, date, date.ticketInventories).totalCapacity
          : 0;

        formattedEvent = {
          ...eventData,
          legalName: businessDetails?.legalName ?? null,
          isVerifiedOrganizer:
            businessDetails?.gstVerificationStatus === "VERIFIED" ||
            (businessDetails?.registrationDocuments.length ?? 0) > 0,
          ticketsBooked,
          spotsLeft: Math.max(capacity - (totals?.seats ?? 0), 0),
          menBooked,
          womenBooked,
          menBookedPercentage: percentage(menBooked),
          womenBookedPercentage: percentage(womenBooked),
          eventType: eventDurationType,
          city: null,
          eventTag: category?.label ?? null,
          eventDate: schedule?.eventDate ?? null,
          startTime: schedule?.startTime ?? null,
          endTime: schedule?.endTime ?? null,
          venueName: venue?.venueName ?? null,
          fullAddress: venue?.fullAddress ?? null,
          heroImage: photos[0]?.photoUrl ?? null,
          featureTags: venue?.tags ?? [],
          is_event_book: bookings.length > 0,
        };
      }

      // =======================================================
      // FINAL MESSAGE
      // =======================================================

      return {
        ...message,

        datePlan: formattedDatePlan,
        event: formattedEvent,
      };
    });

    return formattedMessages;
  },

  /**
   * Create a message.
   */
  async createMessage(data: {
    conversationId: string;
    senderId: string;
    content?: string;
    messageType: MessageType;
    mediaUrl?: string;
    metadata?: Prisma.InputJsonValue | null;
  }) {
    return prisma.$transaction(async (tx) => {
      const metadata =
        data.metadata && typeof data.metadata === "object"
          ? (data.metadata as Record<string, any>)
          : {};
      const message = await tx.chatMessage.create({
        data: {
          conversationId: data.conversationId,
          senderId: data.senderId,
          content: data.content ?? null,
          messageType: data.messageType,
          mediaUrl: data.mediaUrl ?? null,
          metadata: data.metadata ?? undefined,
          // Optional Rose
          roseId:
            data.messageType === MessageType.ROSE && metadata.roseId
              ? metadata.roseId
              : null,

          // Optional Gift
          giftId:
            data.messageType === MessageType.GIFT && metadata.giftId
              ? metadata.giftId
              : null,

          // Optional Compliment
          complimentId:
            data.messageType === MessageType.COMPLIMENT && metadata.complimentId
              ? metadata.complimentId
              : null,
        },
      });

      /**
       * Update conversation's updatedAt.
       *
       * Since updatedAt uses @updatedAt,
       * updating any field will trigger it.
       */
      await tx.conversation.update({
        where: {
          id: data.conversationId,
        },
        data: {
          updatedAt: new Date(),
        },
      });

      return message;
    });
  },

  /**
   * Mark conversation as read.
   */
  async markConversationRead(conversationId: string, userId: string) {
    return prisma.conversationParticipant.update({
      where: {
        conversationId_userId: {
          conversationId,
          userId,
        },
      },

      data: {
        lastReadAt: new Date(),
      },
    });
  },

  /**
   * Mark messages as delivered.
   */
  async markMessagesDelivered(conversationId: string, receiverId: string) {
    return prisma.chatMessage.updateMany({
      where: {
        conversationId,
        senderId: {
          not: receiverId,
        },
        deliveredAt: null,
        deletedAt: null,
      },

      data: {
        deliveredAt: new Date(),
      },
    });
  },

  /**
   * Mark messages as read.
   */
  async markMessagesRead(conversationId: string, userId: string) {
    return prisma.chatMessage.updateMany({
      where: {
        conversationId,
        senderId: {
          not: userId,
        },
        readAt: null,
        deletedAt: null,
      },

      data: {
        readAt: new Date(),
      },
    });
  },

  /**
   * Find message.
   */
  async findMessageById(messageId: string) {
    return prisma.chatMessage.findUnique({
      where: {
        id: messageId,
      },
    });
  },

  /**
   * Soft delete message.
   */
  async deleteMessage(messageId: string) {
    return prisma.chatMessage.update({
      where: {
        id: messageId,
      },

      data: {
        deletedAt: new Date(),
      },
    });
  },

  async findOtherParticipant(conversationId: string, userId: string) {
    const participant = await prisma.conversationParticipant.findFirst({
      where: {
        conversationId,
        userId: {
          not: userId,
        },
      },
      select: {
        userId: true,
        user: {
          select: {
            id: true,
            full_name: true,
          },
        },
      },
    });

    if (!participant) {
      throw new Error("Other participant not found");
    }

    return participant.userId;
  },

  async findOtherParticipantAccountStatus(
    conversationId: string,
    userId: string,
  ) {
    return prisma.conversationParticipant.findFirst({
      where: {
        conversationId,
        userId: {
          not: userId,
        },
      },
      select: {
        user: {
          select: {
            id: true,
            account_status: true,
            deleted_at: true,
          },
        },
      },
    });
  },

  async hasPreviousMessages(conversationId: string) {
    const count = await prisma.chatMessage.count({
      where: {
        conversationId,
      },
    });

    return count > 0;
  },

  async findOtherParticipantDetails(conversationId: string, userId: string) {
    const participant = await prisma.conversationParticipant.findFirst({
      where: {
        conversationId,
        userId: {
          not: userId,
        },
      },
      select: {
        userId: true,

        user: {
          select: {
            id: true,
            full_name: true,
            birth_date: true,

            photos: {
              where: {
                is_primary: true,
              },
              select: {
                media_url: true,
              },
              take: 1,
            },
          },
        },
      },
    });

    if (!participant) {
      throw new Error("Other participant not found");
    }

    return {
      ...participant.user,
      age: calculateAge(participant.user.birth_date),
    };
  },

  // async getUnreadCount(conversationId: string, userId: string) {
  //   const participant = await prisma.conversationParticipant.findUnique({
  //     where: {
  //       conversationId_userId: {
  //         conversationId,
  //         userId,
  //       },
  //     },
  //     select: {
  //       lastReadAt: true,
  //       deletedAt: true,
  //     },
  //   });

  //   if (!participant) {
  //     throw new Error("Conversation participant not found");
  //   }

  //   const unreadCount = await prisma.chatMessage.count({
  //     where: {
  //       conversationId,

  //       // Don't count your own messages
  //       senderId: {
  //         not: userId,
  //       },

  //       readAt: null,
  //       // Messages after the user's last read time
  //       ...(participant.lastReadAt
  //         ? {
  //             createdAt: {
  //               gt: participant.lastReadAt,
  //             },
  //           }
  //         : {}),
  //     },
  //   });

  //   return unreadCount;
  // },

  async getUnreadCount(conversationId: string, userId: string) {
    const participant = await prisma.conversationParticipant.findUnique({
      where: {
        conversationId_userId: {
          conversationId,
          userId,
        },
      },
      select: {
        lastReadAt: true,
        deletedAt: true,
      },
    });

    if (!participant) {
      throw new Error("Conversation participant not found");
    }

    const unreadCount = await prisma.chatMessage.count({
      where: {
        conversationId,

        senderId: {
          not: userId,
        },

        readAt: null,

        ...(participant.lastReadAt && {
          createdAt: {
            gt: participant.lastReadAt,
          },
        }),

        // Exclude messages deleted only for this user
        deletions: {
          none: {
            userId,
          },
        },
      },
    });

    return unreadCount;
  },

  async findConversationParticipants(conversationId: string, userId: string) {
    return prisma.conversationParticipant.findMany({
      where: {
        conversationId,
        userId: {
          not: userId,
        },
      },
      select: {
        userId: true,
      },
    });
  },

  async findParticipants(conversationId: string) {
    return prisma.conversationParticipant.findMany({
      where: {
        conversationId,
      },
      select: {
        userId: true,
      },
    });
  },

  async getUserDetails(userId: string) {
    return prisma.user.findUnique({
      where: {
        id: userId,
      },

      select: {
        id: true,
        full_name: true,
        birth_date: true,

        photos: {
          where: {
            is_primary: true,
          },

          take: 1,

          select: {
            id: true,
            media_url: true,
            media_type: true,
          },
        },
      },
    });
  },

  //DELETE CONVERSATION
  // async deleteConversationForUser(conversationId: string, userId: string) {
  //   return prisma.conversationParticipant.update({
  //     where: {
  //       conversationId_userId: {
  //         conversationId,
  //         userId,
  //       },
  //     },
  //     data: {
  //       deletedAt: new Date(),
  //     },
  //   });
  // },

  async deleteConversationForUser(conversationId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      // Mark existing messages as deleted for this user
      const messages = await tx.chatMessage.findMany({
        where: {
          conversationId,
          deletions: {
            none: {
              userId,
            },
          },
        },
        select: {
          id: true,
        },
      });

      await tx.chatMessageDeletion.createMany({
        data: messages.map((message) => ({
          messageId: message.id,
          userId,
        })),
        skipDuplicates: true,
      });

      // Hide conversation only for this user
      return tx.conversationParticipant.update({
        where: {
          conversationId_userId: {
            conversationId,
            userId,
          },
        },
        data: {
          deletedAt: new Date(),
        },
      });
    });
  },

  //CLEAR ALL CHAT
  async clearChat(conversationId: string, userId: string) {
    const messages = await prisma.chatMessage.findMany({
      where: {
        conversationId,
      },
      select: {
        id: true,
      },
    });

    if (messages.length === 0) {
      return 0;
    }

    await prisma.chatMessageDeletion.createMany({
      data: messages.map((message) => ({
        messageId: message.id,
        userId,
      })),
      skipDuplicates: true,
    });

    return messages.length;
  },

  // async clearChat(conversationId: string, userId: string) {
  //   return prisma.$transaction(async (tx) => {
  //     // 1. Find messages not already cleared for this user
  //     const messages = await tx.chatMessage.findMany({
  //       where: {
  //         conversationId,
  //         deletions: {
  //           none: {
  //             userId,
  //           },
  //         },
  //       },
  //       select: {
  //         id: true,
  //       },
  //     });

  //     // 2. Hide old messages only for this user
  //     const result = await tx.chatMessageDeletion.createMany({
  //       data: messages.map((message) => ({
  //         messageId: message.id,
  //         userId,
  //       })),
  //       skipDuplicates: true,
  //     });

  //     // 3. Hide conversation only for this user
  //     await tx.conversationParticipant.updateMany({
  //       where: {
  //         conversationId,
  //         userId,
  //       },
  //       data: {
  //         clearedAt: new Date(),
  //       },
  //     });

  //     return result.count;
  //   });
  // },

  async findEventById(eventId: string) {
    return prisma.event.findUnique({
      where: {
        id: eventId,
      },
      select: {
        id: true,
        dates: {
          where: { status: { not: "CANCELLED" }, endDateTime: { not: null } },
          select: { status: true, endDateTime: true },
        },
      },
    });
  },

  async createEventInviteMessage(
    conversationId: string,
    senderId: string,
    eventId: string,
  ) {
    return prisma.chatMessage.create({
      data: {
        conversationId,
        senderId,
        messageType: "EVENT_INVITE",
        eventId,
      },
      include: {
        event: true,
        // sender: {
        //   select: {
        //     id: true,
        //     firstName: true,
        //   },
        // },
      },
    });
  },

  //CONVERSATION USER DETAILS WHICH IS AT TOP IN CHAT SECTION
  async getConversationUserDetailsRepository(
    conversationId: string,
    currentUserId: string,
  ) {
    /**
     * 1. Find conversation and participants
     */
    const conversation = await prisma.conversation.findUnique({
      where: {
        id: conversationId,
      },
      include: {
        participants: {
          select: {
            userId: true,
          },
        },
      },
    });

    if (!conversation) {
      throw new Error("Conversation not found");
    }

    /**
     * 2. Make sure current user belongs
     *    to this conversation.
     */
    const currentParticipant = conversation.participants.find(
      (participant) => participant.userId === currentUserId,
    );

    if (!currentParticipant) {
      throw new Error("You are not a participant of this conversation");
    }

    /**
     * 2. Find the other participant
     */
    const otherParticipant = conversation.participants.find(
      (participant) => participant.userId !== currentUserId,
    );

    if (!otherParticipant) {
      throw new Error("Other user not found in conversation");
    }

    const targetUserId = otherParticipant.userId;

    /**
     * 3. Fetch user details
     */
    const user = await prisma.user.findUnique({
      where: {
        id: targetUserId,
      },
      select: {
        id: true,
        full_name: true,
        birth_date: true,

        photos: {
          where: {
            media_type: "IMAGE",
          },
          orderBy: {
            order: "asc",
          },
          select: {
            media_url: true,
          },
          take: 1,
        },

        userPackages: {
          where: {
            status: "ACTIVE",
            OR: [
              {
                endDate: null,
              },
              {
                endDate: {
                  gte: new Date(),
                },
              },
            ],
          },
          orderBy: {
            endDate: "desc",
          },
          take: 1,
          include: {
            package: true,
          },
        },
      },
    });

    if (!user) {
      throw new Error("User not found");
    }

    /**
     * 4. Get match score
     *
     * Check both directions because your UserCompatibility
     * has userId and targetUserId.
     */
    // const compatibility = await prisma.userCompatibility.findFirst({
    //   where: {
    //     OR: [
    //       {
    //         userId: currentUserId,
    //         targetUserId: targetUserId,
    //       },
    //       {
    //         userId: targetUserId,
    //         targetUserId: currentUserId,
    //       },
    //     ],
    //   },
    //   select: {
    //     score: true,
    //     percentage: true,
    //   },
    // });

    /**
     * 5. Check block status
     *
     * If either user has blocked the other, return true.
     */
    const block = await prisma.userBlock.findFirst({
      where: {
        OR: [
          {
            blockerId: currentUserId,
            blockedId: targetUserId,
          },
          {
            blockerId: targetUserId,
            blockedId: currentUserId,
          },
        ],
      },
      select: {
        id: true,
      },
    });

    return {
      conversationId,
      targetUserId,
      user,
      isBlocked: !!block,
    };
  },

  async getConversationCounts(userId: string) {
    // ============================================
    // 1. BASE CONVERSATION FILTER
    // ============================================

    const baseWhere: Prisma.ConversationWhereInput = {
      AND: [
        // Logged-in user must be active participant
        {
          participants: {
            some: {
              userId,
              deletedAt: null,
            },
          },
        },

        // Other user must also be active participant
        {
          participants: {
            some: {
              userId: {
                not: userId,
              },
              deletedAt: null,
            },
          },
        },
      ],
    };

    // ============================================
    // 2. GET CURRENT USER LOCATION
    // ============================================

    const currentUserProfile = await prisma.userProfile.findUnique({
      where: {
        user_id: userId,
      },
      select: {
        latitude: true,
        longitude: true,
      },
    });

    let nearbyUserIds: string[] = [];

    if (
      currentUserProfile?.latitude != null &&
      currentUserProfile?.longitude != null &&
      !(
        Number(currentUserProfile.latitude) === 0 &&
        Number(currentUserProfile.longitude) === 0
      )
    ) {
      const nearbyUsers = await prisma.$queryRaw<{ user_id: string }[]>`
      SELECT up.user_id
      FROM user_profiles up
      WHERE
        up.user_id <> ${userId}::uuid
        AND up.location IS NOT NULL
        AND ST_DWithin(
          up.location,
          ST_SetSRID(
            ST_MakePoint(
              ${Number(currentUserProfile.longitude)},
              ${Number(currentUserProfile.latitude)}
            ),
            4326
          )::geography,
          25000
        )
    `;

      nearbyUserIds = nearbyUsers.map((user) => user.user_id);
    }

    // ============================================
    // 3. CALCULATE ALL COUNTS
    // ============================================

    const [all, nearby, dateInvites, gifts, unread] = await Promise.all([
      // All conversations
      prisma.conversation.count({
        where: baseWhere,
      }),

      // Nearby conversations
      nearbyUserIds.length > 0
        ? prisma.conversation.count({
            where: {
              AND: [
                baseWhere,
                {
                  participants: {
                    some: {
                      userId: {
                        in: nearbyUserIds,
                      },
                      deletedAt: null,
                    },
                  },
                },
              ],
            },
          })
        : Promise.resolve(0),

      // Date invite conversations
      prisma.conversation.count({
        where: {
          AND: [
            baseWhere,
            {
              messages: {
                some: {
                  ...confirmedDateFilter,
                  deletedAt: null,
                  deletions: {
                    none: {
                      userId,
                    },
                  },
                },
              },
            },
          ],
        },
      }),

      // Gift conversations
      prisma.conversation.count({
        where: {
          AND: [
            baseWhere,
            {
              messages: {
                some: {
                  messageType: MessageType.GIFT,
                  deletedAt: null,
                  deletions: {
                    none: {
                      userId,
                    },
                  },
                },
              },
            },
          ],
        },
      }),

      // Unread conversations
      prisma.conversation.count({
        where: {
          AND: [
            baseWhere,
            {
              messages: {
                some: {
                  senderId: {
                    not: userId,
                  },
                  readAt: null,
                  deletedAt: null,
                  deletions: {
                    none: {
                      userId,
                    },
                  },
                },
              },
            },
          ],
        },
      }),
    ]);

    // ============================================
    // 4. GET ONLINE CONVERSATION COUNT
    // ============================================

    // Get all visible conversations of logged-in user
    const userConversations = await prisma.conversation.findMany({
      where: baseWhere,

      select: {
        participants: {
          where: {
            deletedAt: null,
            userId: {
              not: userId,
            },
          },

          select: {
            userId: true,
          },
        },
      },
    });

    // Collect unique other participant IDs
    const otherUserIds = [
      ...new Set(
        userConversations.flatMap((conversation) =>
          conversation.participants.map((participant) => participant.userId),
        ),
      ),
    ];

    // ============================================
    // 5. GET ONLINE STATUS FROM REDIS
    // ============================================

    let onlineUserIds = new Set<string>();

    if (otherUserIds.length > 0) {
      const userPresence = await presenceService.getUsersPresence({
        userIds: otherUserIds,
      });

      onlineUserIds = new Set(
        userPresence
          .filter((user) => user.isOnline === true)
          .map((user) => user.userId),
      );
    }

    // ============================================
    // 6. COUNT ONLINE CONVERSATIONS
    // ============================================

    const online =
      onlineUserIds.size > 0
        ? await prisma.conversation.count({
            where: {
              AND: [
                baseWhere,
                {
                  participants: {
                    some: {
                      userId: {
                        in: [...onlineUserIds],
                      },
                      deletedAt: null,
                    },
                  },
                },
              ],
            },
          })
        : 0;
    return {
      all,
      unread,
      online,
      nearby,
      dateInvites,
      gifts,
    };
  },

  async getMessageCounts(conversationId: string, userId: string) {
    // ============================================
    // COMMON FILTER
    // ============================================

    const where = {
      conversationId,

      deletedAt: null,

      deletions: {
        none: {
          userId,
        },
      },
    };

    // ============================================
    // GET COUNTS
    // ============================================

    const [all, gifts, compliments, dateInvites, events] =
      await prisma.$transaction([
        prisma.chatMessage.count({
          where,
        }),

        prisma.chatMessage.count({
          where: {
            ...where,
            messageType: MessageType.GIFT,
          },
        }),

        prisma.chatMessage.count({
          where: {
            ...where,
            messageType: MessageType.COMPLIMENT,
          },
        }),

        prisma.chatMessage.count({
          where: {
            ...where,
            messageType: {
              in: [
                MessageType.DATE_INVITE,
                MessageType.DATE_CONFIRMED,
                MessageType.DATE_CANCELLED,
              ],
            },
          },
        }),

        prisma.chatMessage.count({
          where: {
            ...where,
            messageType: {
              in: [
                MessageType.EVENT_INVITE,
                MessageType.EVENT_CONFIRM,
                MessageType.EVENT_CANCEL,
              ],
            },
          },
        }),
      ]);

    // ============================================
    // RETURN COUNTS
    // ============================================

    return {
      all,
      gifts,
      compliments,
      dateInvites,
      events,
    };
  },

  async findActiveProgress(conversationId: string, userId: string) {
    const now = new Date();

    return prisma.chatMessage.findFirst({
      where: {
        conversationId,
        deletedAt: null,

        deletions: {
          none: {
            userId,
          },
        },

        OR: [
          {
            rose: {
              is: {
                isUnlocked: false,
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
              },
            },
          },
          {
            gift: {
              is: {
                isUnlocked: false,
                expiresAt: {
                  gt: now,
                },
              },
            },
          },
        ],
      },

      orderBy: [{ createdAt: "asc" }, { id: "asc" }],

      select: {
        id: true,
        messageType: true,

        rose: {
          select: {
            messagesSent: true,
            requiredMessages: true,
            isUnlocked: true,
            expiresAt: true,
          },
        },

        gift: {
          select: {
            messagesSent: true,
            requiredMessages: true,
            isUnlocked: true,
            expiresAt: true,
            giftName: true,
          },
        },
      },
    });
  },
};
