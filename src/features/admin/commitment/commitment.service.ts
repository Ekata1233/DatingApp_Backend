import { Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import {
  CommitmentError,
  GetCommitmentsQuery,
  PairVerificationStatus,
} from "./commitment.types";

// ======================================================
// CONSTANTS
// ======================================================

// ======================================================
// CONSTANTS
// ======================================================

const DAY_MS = 24 * 60 * 60 * 1000;

const WEEK_MS = 7 * DAY_MS;

const RECENTLY_ENDED_DAYS = 30;

const EXCLUSIVE_TAGS = [
  "IN_RELATIONSHIP",
  "ENGAGED",
  "DATE_TO_MARRY",
] as const;

// ======================================================
// LIST USER SELECT
// ======================================================

const commitmentUserSelect = {
  id: true,

  full_name: true,

  profile: {
    select: {
      city: true,
    },
  },

  photos: {
    where: {
      media_type: "IMAGE",
    },

    orderBy: [
      { is_primary: "desc" },
      { order: "asc" },
      { created_at: "asc" },
      { id: "asc" },
    ],

    take: 1,

    select: {
      media_url: true,
    },
  },

  verifications: {
    where: {
      type: "GOVERNMENT_ID",
    },

    select: {
      status: true,
      expiresAt: true,
    },
  },
} satisfies Prisma.UserSelect;

// ======================================================
// DETAILS USER SELECT
// ======================================================

const commitmentDetailsUserSelect = {
  ...commitmentUserSelect,

  birth_date: true,

  gender: true,

  account_status: true,

  deleted_at: true,

  is_phone_verified: true,

  verifications: {
    where: {
      type: {
        in: [
          "GOVERNMENT_ID",
          "FACE_VERIFICATION",
          "VIDEO_VERIFICATION",
        ],
      },
    },

    select: {
      type: true,
      status: true,
      verifiedAt: true,
      expiresAt: true,
    },
  },
} satisfies Prisma.UserSelect;

// ======================================================
// RELATIONSHIP LIST SELECT
// ======================================================

const commitmentListSelect = {
  id: true,
  tag: true,
  status: true,
  startedAt: true,
  endedAt: true,

  user1: {
    select: commitmentUserSelect,
  },

  user2: {
    select: commitmentUserSelect,
  },
} satisfies Prisma.UserRelationshipSelect;

// ======================================================
// RELATIONSHIP DETAILS SELECT
// ======================================================

const commitmentDetailsSelect = {
  id: true,
  tag: true,
  status: true,
  startedAt: true,
  endedAt: true,

  user1: {
    select: commitmentDetailsUserSelect,
  },

  user2: {
    select: commitmentDetailsUserSelect,
  },

  proposal: {
    select: {
      id: true,
      senderId: true,
      receiverId: true,
      status: true,
      createdAt: true,
      respondedAt: true,
    },
  },
} satisfies Prisma.UserRelationshipSelect;
const commitmentRequestSelect = {
  id: true,
  tag: true,
  status: true,
  createdAt: true,
  respondedAt: true,

  sender: {
    select: commitmentUserSelect,
  },

  receiver: {
    select: commitmentUserSelect,
  },
} satisfies Prisma.RelationshipTagProposalSelect;
// ======================================================
// INFERRED TYPES
// ======================================================

type CommitmentListUser =
  Prisma.UserGetPayload<{
    select: typeof commitmentUserSelect;
  }>;

type CommitmentDetailsUser =
  Prisma.UserGetPayload<{
    select: typeof commitmentDetailsUserSelect;
  }>;

// ======================================================
// CALCULATE RELATIONSHIP DURATION
// ======================================================

const calculateDurationDays = (
  startedAt: Date,
  endedAt: Date | null,
  status: string,
  now: Date,
): number | null => {
  const end =
    status === "ENDED"
      ? endedAt
      : now;

  if (!end) {
    return null;
  }

  return Math.max(
    0,
    Math.floor(
      (end.getTime() - startedAt.getTime()) /
        DAY_MS,
    ),
  );
};

// ======================================================
// CALCULATE AGE
// ======================================================

const calculateAge = (
  birthDate: Date | null,
  now: Date,
): number | null => {
  if (!birthDate || birthDate > now) {
    return null;
  }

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

  return age;
};

// ======================================================
// CHECK VALID VERIFICATION
// ======================================================

const isValidVerification = (
  verification: {
    status: string;
    expiresAt: Date | null;
  },
  now: Date,
): boolean => {
  return (
    verification.status === "VERIFIED" &&
    (
      !verification.expiresAt ||
      verification.expiresAt > now
    )
  );
};

// ======================================================
// GET PAIR VERIFICATION STATUS
// ======================================================

const getPairVerification = (
  user1Verified: boolean,
  user2Verified: boolean,
): PairVerificationStatus => {
  if (user1Verified && user2Verified) {
    return "BOTH_VERIFIED";
  }

  if (user1Verified || user2Verified) {
    return "ONE_VERIFIED";
  }

  return "NONE_VERIFIED";
};

// ======================================================
// GET PAIR CITY
// ======================================================

const getPairCity = (
  city1: string | null,
  city2: string | null,
): string | null => {
  const firstCity = city1?.trim() || null;

  const secondCity = city2?.trim() || null;

  if (!firstCity) {
    return secondCity;
  }

  if (!secondCity) {
    return firstCity;
  }

  if (
    firstCity.toLowerCase() ===
    secondCity.toLowerCase()
  ) {
    return firstCity;
  }

  return `${firstCity} / ${secondCity}`;
};

// ======================================================
// MAP LIST USER
// ======================================================

const mapListUser = (
  user: CommitmentListUser,
  now: Date,
) => {
  return {
    id: user.id,

    fullName: user.full_name,

    photoUrl:
      user.photos[0]?.media_url ?? null,

    city:
      user.profile?.city ?? null,

    isVerified:
      user.verifications.some(
        (verification) =>
          isValidVerification(
            verification,
            now,
          ),
      ),
  };
};

// ======================================================
// MAP DETAILS USER
// ======================================================

const mapDetailsUser = (
  user: CommitmentDetailsUser,
  now: Date,
) => {
  const getVerification = (
    type:
      | "GOVERNMENT_ID"
      | "FACE_VERIFICATION"
      | "VIDEO_VERIFICATION",
  ) => {
    const verification =
      user.verifications.find(
        (item) => item.type === type,
      );

    if (!verification) {
      return {
        status: "NOT_STARTED",
        isVerified: false,
        verifiedAt: null,
      };
    }

    const isVerified =
      isValidVerification(
        verification,
        now,
      );

    return {
      status:
        verification.status === "VERIFIED" &&
        !isVerified
          ? "EXPIRED"
          : verification.status,

      isVerified,

      verifiedAt:
        verification.verifiedAt,
    };
  };

  const governmentId =
    getVerification("GOVERNMENT_ID");

  return {
    id: user.id,

    fullName: user.full_name,

    photoUrl:
      user.photos[0]?.media_url ?? null,

    age: calculateAge(
      user.birth_date,
      now,
    ),

    gender: user.gender,

    city:
      user.profile?.city ?? null,

    accountStatus:
      user.account_status,

    isDeleted:
      user.deleted_at !== null,

    isVerified:
      governmentId.isVerified,

    verification: {
      phone: {
        isVerified:
          user.is_phone_verified,

        status:
          user.is_phone_verified
            ? "VERIFIED"
            : "NOT_STARTED",
      },

      governmentId,

      face: getVerification(
        "FACE_VERIFICATION",
      ),

      video: getVerification(
        "VIDEO_VERIFICATION",
      ),
    },
  };
};

// ======================================================
// GET ALL COMMITMENTS
// ======================================================
const getCommitmentDashboardData = async (
  now: Date,
) => {
  const weekStart = new Date(
    now.getTime() - WEEK_MS,
  );

  const previousWeekStart = new Date(
    now.getTime() - 2 * WEEK_MS,
  );

  const exclusiveWhere:
    Prisma.UserRelationshipWhereInput = {
      tag: {
        in: [...EXCLUSIVE_TAGS],
      },
    };

  const pendingWhere:
    Prisma.RelationshipTagProposalWhereInput = {
      tag: {
        in: [...EXCLUSIVE_TAGS],
      },

      status: "PENDING",
    };

  const [
    activeExclusivePairs,
    pendingRequests,
    startedThisWeek,
    endedThisWeek,
    endedLastWeek,
    averageStartDate,
    requests,
    intentionGroups,
    intentionOptions,
  ] = await prisma.$transaction([
    // ACTIVE EXCLUSIVE PAIRS

    prisma.userRelationship.count({
      where: {
        ...exclusiveWhere,
        status: "ACTIVE",
      },
    }),

    // PENDING REQUESTS

    prisma.relationshipTagProposal.count({
      where: pendingWhere,
    }),

    // RELATIONSHIPS STARTED THIS WEEK

    prisma.userRelationship.count({
      where: {
        ...exclusiveWhere,

        startedAt: {
          gte: weekStart,
          lte: now,
        },
      },
    }),

    // ENDED THIS WEEK

    prisma.userRelationship.count({
      where: {
        ...exclusiveWhere,

        status: "ENDED",

        endedAt: {
          gte: weekStart,
          lte: now,
        },
      },
    }),

    // ENDED PREVIOUS WEEK

    prisma.userRelationship.count({
      where: {
        ...exclusiveWhere,

        status: "ENDED",

        endedAt: {
          gte: previousWeekStart,
          lt: weekStart,
        },
      },
    }),

    // AVERAGE ACTIVE RELATIONSHIP DURATION
    // PostgreSQL calculates the average directly.

    prisma.$queryRaw<
      { averageDays: number | null }[]
    >`
      SELECT AVG(
        EXTRACT(
          EPOCH FROM (
            ${now}::timestamptz -
            "startedAt"
          )
        ) / 86400
      )::double precision AS "averageDays"
      FROM "user_relationships"
      WHERE "status"::text = 'ACTIVE'
      AND "tag"::text IN (
        'IN_RELATIONSHIP',
        'ENGAGED',
        'DATE_TO_MARRY'
      )
      AND "startedAt" <= ${now}
    `,

    // LATEST PENDING REQUESTS

    prisma.relationshipTagProposal.findMany({
      where: pendingWhere,

      select: commitmentRequestSelect,

      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],

      take: 3,
    }),

    // GROUP USER INTENTIONS

    prisma.user.groupBy({
      by: ["intentionId"],

      where: {
        deleted_at: null,
        account_status: "ACTIVE",
        onboarding_completed: true,

        intentionId: {
          not: null,
        },
      },

      _count: {
        _all: true,
      },
    }),

    // INTENTION LABELS

    prisma.intentionOption.findMany({
      select: {
        id: true,
        option: true,
      },
    }),
  ]);

  // ==========================================
  // AVERAGE DURATION
  // ==========================================

  const averageExclusivityDays = Math.max(
    0,
    Math.round(
      averageStartDate[0]?.averageDays ?? 0,
    ),
  );

  // ==========================================
  // WEEKLY CHANGE
  // ==========================================

  const endedChangePercentage =
    endedLastWeek > 0
      ? Math.round(
          (
            (endedThisWeek - endedLastWeek) /
            endedLastWeek
          ) * 100,
        )
      : null;

  // ==========================================
  // COMMITMENT INTENT
  // ==========================================

  const intentionMap = new Map(
    intentionOptions.map((item) => [
      item.id,
      item.option,
    ]),
  );

  const intentCounts = new Map<string, number>();

  for (const item of intentionGroups) {
    if (!item.intentionId) continue;

    const label = intentionMap.get(
      item.intentionId,
    );

    if (!label) continue;

    const count = item._count._all;

    intentCounts.set(
      label,
      (intentCounts.get(label) ?? 0) + count,
    );
  }

  const totalIntentUsers = Array.from(
    intentCounts.values(),
  ).reduce(
    (total, count) => total + count,
    0,
  );

  const commitmentIntent = Array.from(
    intentCounts.entries(),
  ).map(([label, count]) => ({
    label,
    count,

    percentage:
      totalIntentUsers > 0
        ? Math.round(
            (count / totalIntentUsers) * 100,
          )
        : 0,
  })).sort(
    (a, b) => b.count - a.count,
  );

  // ==========================================
  // MAP PENDING REQUESTS
  // ==========================================

  const exclusivityRequests = requests.map(
    (request) => {
      const sender = mapListUser(
        request.sender,
        now,
      );

      const receiver = mapListUser(
        request.receiver,
        now,
      );

      return {
        id: request.id,

        tag: request.tag,

        status: request.status,

        sender,

        receiver,

        city: getPairCity(
          sender.city,
          receiver.city,
        ),

        requestedAt: request.createdAt,

        daysAgo: Math.max(
          0,
          Math.floor(
            (
              now.getTime() -
              request.createdAt.getTime()
            ) / DAY_MS,
          ),
        ),
      };
    },
  );

  // ==========================================
  // FINAL DASHBOARD DATA
  // ==========================================

  return {
    stats: {
      activeExclusivePairs,
      pendingRequests,
      averageExclusivityDays,
      startedThisWeek,
      endedThisWeek,
      endedLastWeek,
      endedChangePercentage,
    },

    commitmentIntent: {
      totalUsers: totalIntentUsers,
      items: commitmentIntent,
    },

    exclusivityRequests: {
      total: pendingRequests,
      items: exclusivityRequests,
    },
  };
};
export const getAllCommitmentsService =
  async (
    query: GetCommitmentsQuery,
  ) => {
    const {
      page,
      limit,
      search,
      city,
      tag,
      status,
    } = query;

    const now = new Date();
    const dashboard =
  await getCommitmentDashboardData(now);

    const skip = (page - 1) * limit;

    const recentEndedDate = new Date(
      now.getTime() -
        RECENTLY_ENDED_DAYS * DAY_MS,
    );
const EXCLUSIVE_TAGS = [
  "IN_RELATIONSHIP",
  "ENGAGED",
  "DATE_TO_MARRY",
] as const;

const WEEK_MS = 7 * DAY_MS;
    // ==============================================
    // BASE FILTER
    // ==============================================

    const baseWhere:
      Prisma.UserRelationshipWhereInput = {
        tag: tag
          ? tag
          : {
              in: [
                "IN_RELATIONSHIP",
                "ENGAGED",
                "DATE_TO_MARRY",
              ],
            },
      };

    const filters:
      Prisma.UserRelationshipWhereInput[] = [];

    // ==============================================
    // SEARCH FILTER
    // ==============================================

    if (search) {
      filters.push({
        OR: [
          {
            user1: {
              is: {
                full_name: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          },
          {
            user2: {
              is: {
                full_name: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          },
        ],
      });
    }

    // ==============================================
    // CITY FILTER
    // ==============================================

    if (city) {
      filters.push({
        OR: [
          {
            user1: {
              is: {
                profile: {
                  is: {
                    city: {
                      equals: city,
                      mode: "insensitive",
                    },
                  },
                },
              },
            },
          },
          {
            user2: {
              is: {
                profile: {
                  is: {
                    city: {
                      equals: city,
                      mode: "insensitive",
                    },
                  },
                },
              },
            },
          },
        ],
      });
    }

    if (filters.length > 0) {
      baseWhere.AND = filters;
    }

    // ==============================================
    // STATUS FILTER
    // ==============================================

    const where:
      Prisma.UserRelationshipWhereInput = {
        ...baseWhere,

        ...(status ? { status } : {}),
      };

    // ==============================================
    // FETCH DATA AND COUNTS
    // ==============================================

    const [
      relationships,
      total,
      activePairs,
      endedPairs,
      recentlyEndedPairs,
    ] = await prisma.$transaction(
      [
        prisma.userRelationship.findMany({
          where,

          select: commitmentListSelect,

          orderBy: [
            { status: "asc" },
            { startedAt: "desc" },
            { id: "asc" },
          ],

          skip,
          take: limit,
        }),

        prisma.userRelationship.count({
          where,
        }),

        prisma.userRelationship.count({
          where: {
            ...baseWhere,
            status: "ACTIVE",
          },
        }),

        prisma.userRelationship.count({
          where: {
            ...baseWhere,
            status: "ENDED",
          },
        }),

        prisma.userRelationship.count({
          where: {
            ...baseWhere,
            status: "ENDED",

            endedAt: {
              gte: recentEndedDate,
              lte: now,
            },
          },
        }),
      ],

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .RepeatableRead,
      },
    );

    // ==============================================
    // MAP LIST RESPONSE
    // ==============================================

    const items = relationships.map(
      (relationship) => {
        const user1 = mapListUser(
          relationship.user1,
          now,
        );

        const user2 = mapListUser(
          relationship.user2,
          now,
        );

        return {
          id: relationship.id,

          user1,
          user2,

          city: getPairCity(
            user1.city,
            user2.city,
          ),

          tag: relationship.tag,

          status: relationship.status,

          startedAt:
            relationship.startedAt,

          endedAt:
            relationship.endedAt,

          durationDays:
            calculateDurationDays(
              relationship.startedAt,
              relationship.endedAt,
              relationship.status,
              now,
            ),

          verificationStatus:
            getPairVerification(
              user1.isVerified,
              user2.isVerified,
            ),
        };
      },
    );

    return {
  stats: dashboard.stats,

  commitmentIntent:
    dashboard.commitmentIntent,

  exclusivityRequests:
    dashboard.exclusivityRequests,

  summary: {
    totalPairs:
      activePairs + endedPairs,

    activePairs,

    endedPairs,

    recentlyEndedPairs,
  },

  items,

  pagination: {
    page,
    limit,
    total,

    totalPages:
      Math.ceil(total / limit),

    hasNextPage:
      page * limit < total,

    hasPreviousPage:
      page > 1,
  },
};
  };

// ======================================================
// GET COMMITMENT DETAILS
// ======================================================

export const getCommitmentDetailsService =
  async (
    relationshipId: string,
  ) => {
    const now = new Date();

    const relationship =
      await prisma.userRelationship.findUnique({
        where: {
          id: relationshipId,
        },

        select:
          commitmentDetailsSelect,
      });

    if (!relationship) {
      throw new CommitmentError(
        "Relationship not found",
        404,
      );
    }

    // ==============================================
    // MAP BOTH USERS
    // ==============================================

    const user1 = mapDetailsUser(
      relationship.user1,
      now,
    );

    const user2 = mapDetailsUser(
      relationship.user2,
      now,
    );

    // ==============================================
    // MAP PROPOSAL
    // ==============================================

    const proposal = relationship.proposal;

    const getUserName = (
      userId: string,
    ) => {
      if (userId === user1.id) {
        return user1.fullName;
      }

      if (userId === user2.id) {
        return user2.fullName;
      }

      return null;
    };

    // ==============================================
    // FINAL RESPONSE
    // ==============================================

    return {
      id: relationship.id,

      relationship: {
        tag: relationship.tag,

        status: relationship.status,

        city: getPairCity(
          user1.city,
          user2.city,
        ),

        startedAt:
          relationship.startedAt,

        endedAt:
          relationship.endedAt,

        durationDays:
          calculateDurationDays(
            relationship.startedAt,
            relationship.endedAt,
            relationship.status,
            now,
          ),

        verificationStatus:
          getPairVerification(
            user1.isVerified,
            user2.isVerified,
          ),
      },

      user1,

      user2,

      proposal: proposal
        ? {
            id: proposal.id,

            status: proposal.status,

            proposedBy: {
              id: proposal.senderId,

              fullName: getUserName(
                proposal.senderId,
              ),
            },

            proposedTo: {
              id: proposal.receiverId,

              fullName: getUserName(
                proposal.receiverId,
              ),
            },

            proposedAt:
              proposal.createdAt,

            respondedAt:
              proposal.respondedAt,
          }
        : null,
    };
  };

  export const getCommitmentRequestDetailsService =
  async (proposalId: string) => {
    const now = new Date();

    const proposal =
      await prisma.relationshipTagProposal.findUnique({
        where: {
          id: proposalId,
        },

        select: {
          id: true,
          tag: true,
          status: true,
          createdAt: true,
          respondedAt: true,

          sender: {
            select:
              commitmentDetailsUserSelect,
          },

          receiver: {
            select:
              commitmentDetailsUserSelect,
          },

          relationship: {
            select: {
              id: true,
              status: true,
              startedAt: true,
              endedAt: true,
            },
          },
        },
      });

    if (!proposal) {
      throw new CommitmentError(
        "Commitment request not found",
        404,
      );
    }

    const sender = mapDetailsUser(
      proposal.sender,
      now,
    );

    const receiver = mapDetailsUser(
      proposal.receiver,
      now,
    );

    return {
      id: proposal.id,

      tag: proposal.tag,

      status: proposal.status,

      city: getPairCity(
        sender.city,
        receiver.city,
      ),

      requestedAt: proposal.createdAt,

      respondedAt: proposal.respondedAt,

      sender,

      receiver,

      relationship: proposal.relationship,
    };
  };