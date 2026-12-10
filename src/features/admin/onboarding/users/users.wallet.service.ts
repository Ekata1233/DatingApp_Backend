import {
  Prisma,
  TransactionType,
  RoseTransactionType,
  ComplimentTransactionType,
  BoostTransactionType,
  DatePlanTransactionType,
} from "@prisma/client";


import {
  AdminUserWalletQuery,
  AdminUserWalletBalances,
  AdminWalletPagination,
} from "./users.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// HELPER - CONVERT DECIMAL TO NUMBER
// ==========================================

const toNumber = (
  value: Prisma.Decimal | number | null | undefined,
): number => {
  return Number(value ?? 0);
};

// ==========================================
// HELPER - PAGINATION
// ==========================================

const buildPagination = (
  page: number,
  limit: number,
  totalItems: number,
): AdminWalletPagination => {
  const totalPages = Math.ceil(totalItems / limit);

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
// HELPER - DATE FILTER
// ==========================================

const buildDateFilter = (
  startDate?: string,
  endDate?: string,
): Prisma.DateTimeFilter | undefined => {
  if (!startDate && !endDate) {
    return undefined;
  }

  const filter: Prisma.DateTimeFilter = {};

  if (startDate) {
    filter.gte = new Date(
      `${startDate}T00:00:00.000Z`,
    );
  }

  if (endDate) {
    const nextDay = new Date(
      `${endDate}T00:00:00.000Z`,
    );

    nextDay.setUTCDate(
      nextDay.getUTCDate() + 1,
    );

    filter.lt = nextDay;
  }

  return filter;
};

// ==========================================
// COMMON - GET ALL WALLET BALANCES
// ==========================================

const getAllWalletBalances = async (
  userId: string,
): Promise<AdminUserWalletBalances> => {
  const now = new Date();

  const [
    wallet,
    roseBalance,
    complimentBalance,
    boostBalance,
    datePlanStats,
    hostedCount,
    joinedCount,
  ] = await Promise.all([
    // Coins

    prisma.wallet.findUnique({
      where: { userId },
      select: {
        balance: true,
      },
    }),

    // Roses

    prisma.userRoseBalance.findUnique({
      where: { userId },
      select: {
        totalRoses: true,
      },
    }),

    // Compliments

    prisma.userComplimentBalance.findUnique({
      where: { userId },
      select: {
        totalCompliments: true,
      },
    }),

    // Boosts

    prisma.userBoost.aggregate({
      where: {
        user_id: userId,
        is_active: true,
        start_at: {
          lte: now,
        },
        OR: [
          {
            expires_at: null,
          },
          {
            expires_at: {
              gt: now,
            },
          },
        ],
      },
      _sum: {
        total_boosts: true,
        remaining_boosts: true,
      },
    }),

    // Date plan balance

    prisma.datePlanUserStats.findUnique({
      where: { userId },
      select: {
        balance: true,
      },
    }),

    // Hosted confirmed dates

    prisma.dateConfirmed.count({
      where: {
        hostUserId: userId,
        status: {
          in: ["UPCOMING", "COMPLETED"],
        },
      },
    }),

    // Joined confirmed dates

    prisma.dateConfirmed.count({
      where: {
        participantId: userId,
        status: {
          in: ["UPCOMING", "COMPLETED"],
        },
      },
    }),
  ]);

  return {
    coins: {
      balance: toNumber(wallet?.balance),
    },

    roses: {
      balance: roseBalance?.totalRoses ?? 0,
    },

    compliments: {
      balance:
        complimentBalance?.totalCompliments ?? 0,
    },

    boosts: {
      total:
        boostBalance._sum.total_boosts ?? 0,

      remaining:
        boostBalance._sum.remaining_boosts ?? 0,
    },

    datePlans: {
      balance: datePlanStats?.balance ?? 0,
      hosted: hostedCount,
      joined: joinedCount,
    },
  };
};

// ==========================================
// SECTION 1 - COINS WALLET
// ==========================================

const getCoinsWallet = async (
  userId: string,
  query: AdminUserWalletQuery,
) => {
  const {
    page,
    limit,
    transactionType,
    status,
    startDate,
    endDate,
  } = query;

  const skip = (page - 1) * limit;

  const wallet = await prisma.wallet.findUnique({
    where: { userId },
    select: {
      id: true,
      balance: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  // Return empty wallet if not created

  if (!wallet) {
    return {
      summary: {
        balance: 0,
        totalDeposited: 0,
        totalSpent: 0,
        totalWithdrawn: 0,
        totalRefunded: 0,
        totalRewards: 0,
        totalPackageBonus: 0,
        pendingTransactionsCount: 0,
        failedTransactionsCount: 0,
        totalTransactions: 0,
      },

      balanceDetails: null,
      transactions: [],
      purchases: [],
      usage: [],

      pagination: buildPagination(
        page,
        limit,
        0,
      ),
    };
  }

  // Base filter

  const baseWhere: Prisma.WalletTransactionWhereInput = {
    walletId: wallet.id,
  };

  // Transaction list filter

  const where: Prisma.WalletTransactionWhereInput = {
    ...baseWhere,
  };

  if (transactionType) {
    where.type =
      transactionType as TransactionType;
  }

  if (status) {
    where.status = status;
  }

  const dateFilter = buildDateFilter(
    startDate,
    endDate,
  );

  if (dateFilter) {
    where.createdAt = dateFilter;
  }

  const [
    transactions,
    totalItems,
    successfulTransactions,
    pendingTransactionsCount,
    failedTransactionsCount,
    totalTransactions,
    googlePlayPurchases,
  ] = await Promise.all([
    // Transaction history

    prisma.walletTransaction.findMany({
      where,
      skip,
      take: limit,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      select: {
        id: true,
        walletId: true,
        type: true,
        source: true,
        status: true,
        amount: true,
        referenceId: true,
        description: true,
        balanceBefore: true,
        balanceAfter: true,
        createdAt: true,
      },
    }),

    // Filtered count

    prisma.walletTransaction.count({
      where,
    }),

    // Lifetime successful transaction summary

    prisma.walletTransaction.groupBy({
      by: ["type"],
      where: {
        ...baseWhere,
        status: "SUCCESS",
      },
      _sum: {
        amount: true,
      },
    }),

    // Pending transactions

    prisma.walletTransaction.count({
      where: {
        ...baseWhere,
        status: "PENDING",
      },
    }),

    // Failed transactions

    prisma.walletTransaction.count({
      where: {
        ...baseWhere,
        status: "FAILED",
      },
    }),

    // All transactions

    prisma.walletTransaction.count({
      where: baseWhere,
    }),

    // Google Play purchase history

    prisma.walletGooglePlayPurchase.findMany({
      where: { userId },
      take: 20,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        productId: true,
        orderId: true,
        amount: true,
        status: true,
        walletTransactionId: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  // Build transaction amount map

  const totals = new Map<
    TransactionType,
    number
  >();

  for (const item of successfulTransactions) {
    totals.set(
      item.type,
      Math.abs(
        toNumber(item._sum?.amount),
      ),
    );
  }

  // Link Google Play purchases to transactions
  // for payment method display.

  const transactionIds = transactions.map(
    (item) => item.id,
  );

  const linkedPurchases =
    transactionIds.length > 0
      ? await prisma.walletGooglePlayPurchase.findMany({
          where: {
            userId,
            walletTransactionId: {
              in: transactionIds,
            },
          },
          select: {
            walletTransactionId: true,
            orderId: true,
            productId: true,
          },
        })
      : [];

  const purchaseMap = new Map(
    linkedPurchases.map((item) => [
      item.walletTransactionId,
      item,
    ]),
  );

  return {
    summary: {
      balance: toNumber(wallet.balance),

      totalDeposited:
        totals.get("DEPOSIT") ?? 0,

      totalSpent:
        totals.get("PURCHASE") ?? 0,

      totalWithdrawn:
        totals.get("WITHDRAW") ?? 0,

      totalRefunded:
        totals.get("REFUND") ?? 0,

      totalRewards:
        totals.get("REWARD") ?? 0,

      totalPackageBonus:
        totals.get("PACKAGE_BONUS") ?? 0,

      pendingTransactionsCount,
      failedTransactionsCount,
      totalTransactions,
    },

    balanceDetails: {
      id: wallet.id,
      balance: toNumber(wallet.balance),
      createdAt: wallet.createdAt,
      updatedAt: wallet.updatedAt,
    },

    transactions: transactions.map((item) => {
      const purchase = purchaseMap.get(
        item.id,
      );

      return {
        id: item.id,
        walletId: item.walletId,
        type: item.type,
        source: item.source,
        status: item.status,

        amount: toNumber(item.amount),
        unit: "COINS",

        referenceId: item.referenceId,
        description: item.description,

        balanceBefore: toNumber(
          item.balanceBefore,
        ),

        balanceAfter: toNumber(
          item.balanceAfter,
        ),

        paymentMethod: purchase
          ? "GOOGLE_PLAY"
          : null,

        paymentReference: purchase
          ? purchase.orderId
          : null,

        createdAt: item.createdAt,
      };
    }),

    purchases: googlePlayPurchases.map(
      (item) => ({
        ...item,
        amount: toNumber(item.amount),
        paymentMethod: "GOOGLE_PLAY",
      }),
    ),

    usage: [],

    pagination: buildPagination(
      page,
      limit,
      totalItems,
    ),
  };
};

// ==========================================
// SECTION 2 - ROSES WALLET
// ==========================================

const getRosesWallet = async (
  userId: string,
  query: AdminUserWalletQuery,
) => {
  const {
    page,
    limit,
    transactionType,
    startDate,
    endDate,
  } = query;

  const skip = (page - 1) * limit;

  const where: Prisma.RoseTransactionWhereInput = {
    userId,
  };

  if (transactionType) {
    where.type =
      transactionType as RoseTransactionType;
  }

  const dateFilter = buildDateFilter(
    startDate,
    endDate,
  );

  if (dateFilter) {
    where.createdAt = dateFilter;
  }

  const [
    balance,
    transactions,
    totalItems,
    purchases,
    receivedCount,
  ] = await Promise.all([
    // Rose balance

    prisma.userRoseBalance.findUnique({
      where: { userId },
    }),

    // Rose transactions

    prisma.roseTransaction.findMany({
      where,
      skip,
      take: limit,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      include: {
        purchase: {
          select: {
            id: true,
            quantity: true,
            amount: true,
            paymentMethod: true,
            paymentId: true,
            walletTransactionId: true,
          },
        },
      },
    }),

    // Transaction count

    prisma.roseTransaction.count({
      where,
    }),

    // Purchase history

    prisma.rosePurchase.findMany({
      where: { userId },
      take: 20,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        quantity: true,
        amount: true,
        paymentMethod: true,
        paymentId: true,
        walletTransactionId: true,
        createdAt: true,
      },
    }),

    // Received roses

    prisma.userRose.count({
      where: {
        receiverId: userId,
      },
    }),
  ]);

  return {
    summary: {
      balance: balance?.totalRoses ?? 0,
      freeRoses: balance?.freeRoses ?? 0,

      purchasedRoses:
        balance?.purchasedRoses ?? 0,

      totalRosesSent:
        balance?.totalRosesSent ?? 0,

      totalRosesReceived: receivedCount,

      weeklyLimit: balance?.weeklyLimit ?? 0,
    },

    balanceDetails: balance
      ? {
          id: balance.id,
          totalRoses: balance.totalRoses,
          freeRoses: balance.freeRoses,
          purchasedRoses: balance.purchasedRoses,
          weeklyLimit: balance.weeklyLimit,
          totalRosesSent: balance.totalRosesSent,
          lastResetAt: balance.lastResetAt,
          nextResetAt: balance.nextResetAt,
          createdAt: balance.createdAt,
          updatedAt: balance.updatedAt,
        }
      : null,

    transactions: transactions.map((item) => ({
      id: item.id,
      type: item.type,
      quantity: item.quantity,
      unit: "ROSES",

      balanceAfter: item.roseBalanceAfter,

      purchaseId: item.purchaseId,

      paymentMethod:
        item.purchase?.paymentMethod ??
        (
          item.type === "PACKAGE_CREDIT" ||
          item.type === "PACKAGE_SEND"
            ? "PACKAGE"
            : null
        ),

      amount: item.purchase
        ? toNumber(item.purchase.amount)
        : null,

      paymentReference:
        item.purchase?.paymentId ?? null,

      createdAt: item.createdAt,
    })),

    purchases: purchases.map((item) => ({
      ...item,
      amount: toNumber(item.amount),
    })),

    usage: [],

    pagination: buildPagination(
      page,
      limit,
      totalItems,
    ),
  };
};

// ==========================================
// SECTION 3 - COMPLIMENTS WALLET
// ==========================================

const getComplimentsWallet = async (
  userId: string,
  query: AdminUserWalletQuery,
) => {
  const {
    page,
    limit,
    transactionType,
    startDate,
    endDate,
  } = query;

  const skip = (page - 1) * limit;

  const where: Prisma.ComplimentTransactionWhereInput = {
    userId,
  };

  if (transactionType) {
    where.type =
      transactionType as ComplimentTransactionType;
  }

  const dateFilter = buildDateFilter(
    startDate,
    endDate,
  );

  if (dateFilter) {
    where.createdAt = dateFilter;
  }

  const [
    balance,
    transactions,
    totalItems,
    purchases,
    receivedCount,
  ] = await Promise.all([
    // Compliment balance

    prisma.userComplimentBalance.findUnique({
      where: { userId },
    }),

    // Compliment transactions

    prisma.complimentTransaction.findMany({
      where,
      skip,
      take: limit,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      include: {
        purchase: {
          select: {
            id: true,
            quantity: true,
            amount: true,
            paymentMethod: true,
            paymentId: true,
            walletTransactionId: true,
          },
        },
      },
    }),

    // Transaction count

    prisma.complimentTransaction.count({
      where,
    }),

    // Purchase history

    prisma.complimentPurchase.findMany({
      where: { userId },
      take: 20,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        quantity: true,
        amount: true,
        paymentMethod: true,
        paymentId: true,
        walletTransactionId: true,
        createdAt: true,
      },
    }),

    // Received compliments

    prisma.userCompliment.count({
      where: {
        receiverId: userId,
      },
    }),
  ]);

  return {
    summary: {
      balance:
        balance?.totalCompliments ?? 0,

      freeCompliments:
        balance?.freeCompliments ?? 0,

      purchasedCompliments:
        balance?.purchasedCompliments ?? 0,

      totalComplimentsSent:
        balance?.totalComplimentsSent ?? 0,

      totalComplimentsReceived:
        receivedCount,

      weeklyLimit:
        balance?.weeklyLimit ?? 0,
    },

    balanceDetails: balance
      ? {
          id: balance.id,

          totalCompliments:
            balance.totalCompliments,

          freeCompliments:
            balance.freeCompliments,

          purchasedCompliments:
            balance.purchasedCompliments,

          weeklyLimit:
            balance.weeklyLimit,

          totalComplimentsSent:
            balance.totalComplimentsSent,

          lastResetAt: balance.lastResetAt,
          nextResetAt: balance.nextResetAt,
          createdAt: balance.createdAt,
          updatedAt: balance.updatedAt,
        }
      : null,

    transactions: transactions.map((item) => ({
      id: item.id,
      type: item.type,
      quantity: item.quantity,
      unit: "COMPLIMENTS",

      balanceAfter:
        item.complimentBalanceAfter,

      purchaseId: item.purchaseId,

      paymentMethod:
        item.purchase?.paymentMethod ??
        (
          item.type === "PACKAGE_CREDIT" ||
          item.type === "PACKAGE_SEND"
            ? "PACKAGE"
            : null
        ),

      amount: item.purchase
        ? toNumber(item.purchase.amount)
        : null,

      paymentReference:
        item.purchase?.paymentId ?? null,

      createdAt: item.createdAt,
    })),

    purchases: purchases.map((item) => ({
      ...item,
      amount: toNumber(item.amount),
    })),

    usage: [],

    pagination: buildPagination(
      page,
      limit,
      totalItems,
    ),
  };
};

// ==========================================
// SECTION 4 - BOOSTS WALLET
// ==========================================

const getBoostsWallet = async (
  userId: string,
  query: AdminUserWalletQuery,
) => {
  const {
    page,
    limit,
    transactionType,
    startDate,
    endDate,
  } = query;

  const skip = (page - 1) * limit;

  const now = new Date();

  const where: Prisma.BoostTransactionWhereInput = {
    userId,
  };

  if (transactionType) {
    where.type =
      transactionType as BoostTransactionType;
  }

  const dateFilter = buildDateFilter(
    startDate,
    endDate,
  );

  if (dateFilter) {
    where.createdAt = dateFilter;
  }

  const [
    boostBalance,
    transactions,
    totalItems,
    purchases,
    boostUsages,
    boostStats,
    transactionTotals,
    activeBoostCount,
    allocations,
  ] = await Promise.all([
    // Available boost balance

    prisma.userBoost.aggregate({
      where: {
        user_id: userId,
        is_active: true,
        start_at: {
          lte: now,
        },
        OR: [
          {
            expires_at: null,
          },
          {
            expires_at: {
              gt: now,
            },
          },
        ],
      },
      _sum: {
        total_boosts: true,
        remaining_boosts: true,
      },
    }),

    // Boost transactions

    prisma.boostTransaction.findMany({
      where,
      skip,
      take: limit,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      include: {
        purchase: {
          select: {
            id: true,
            boostOptionId: true,
            quantity: true,
            amount: true,
            paymentMethod: true,
            paymentId: true,
            walletTransactionId: true,
          },
        },
      },
    }),

    // Transaction count

    prisma.boostTransaction.count({
      where,
    }),

    // Boost purchases

    prisma.boostPurchase.findMany({
      where: { userId },
      take: 20,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        boostOptionId: true,
        quantity: true,
        amount: true,
        paymentMethod: true,
        paymentId: true,
        walletTransactionId: true,
        createdAt: true,
      },
    }),

    // Boost usage history

    prisma.boostUsage.findMany({
      where: {
        user_id: userId,
      },
      take: 20,
      orderBy: {
        started_at: "desc",
      },
      select: {
        id: true,
        user_boost_id: true,
        display_name: true,
        boost_type: true,
        duration: true,
        started_at: true,
        ended_at: true,
        expected_end_at: true,
        is_active: true,
        total_views: true,
        total_likes: true,
        total_interests: true,
        total_reach: true,
      },
    }),

    // Boost performance

    prisma.userBoostStats.findUnique({
      where: {
        user_id: userId,
      },
    }),

    // Lifetime transaction totals

    prisma.boostTransaction.groupBy({
      by: ["type"],
      where: {
        userId,
      },
      _sum: {
        quantity: true,
      },
    }),

    // Currently active boosts

   // Currently active boosts

prisma.boostUsage.count({
  where: {
    user_id: userId,
    is_active: true,
    ended_at: null,
    expected_end_at: {
      gt: now,
    },
  },
}),

    // Boost allocations

    prisma.userBoost.findMany({
      where: {
        user_id: userId,
      },
      take: 20,
      orderBy: {
        created_at: "desc",
      },
      select: {
        id: true,
        boostId: true,
        boost_option_id: true,
        total_boosts: true,
        remaining_boosts: true,
        weeklyLimit: true,
        last_reset_at: true,
        next_reset_at: true,
        start_at: true,
        expires_at: true,
        is_active: true,
        created_at: true,
      },
    }),
  ]);

  const totals = new Map<
    BoostTransactionType,
    number
  >();

  for (const item of transactionTotals) {
    totals.set(
      item.type,
      Math.abs(item._sum?.quantity ?? 0),
    );
  }

  return {
    summary: {
      totalBoosts:
        boostBalance._sum.total_boosts ?? 0,

      remainingBoosts:
        boostBalance._sum.remaining_boosts ?? 0,

      totalPurchased:
        totals.get("PURCHASE") ?? 0,

      totalPackageCredits:
        totals.get("PACKAGE_CREDIT") ?? 0,

      totalUsed:
        totals.get("USE") ?? 0,

      totalExpired:
        totals.get("EXPIRE") ?? 0,

      totalRefunded:
        totals.get("REFUND") ?? 0,

      activeBoosts: activeBoostCount,
    },

    balanceDetails: {
      totalBoosts:
        boostBalance._sum.total_boosts ?? 0,

      remainingBoosts:
        boostBalance._sum.remaining_boosts ?? 0,

      allocations: allocations.map((item) => ({
        id: item.id,
        boostId: item.boostId,
        boostOptionId: item.boost_option_id,
        totalBoosts: item.total_boosts,
        remainingBoosts: item.remaining_boosts,
        weeklyLimit: item.weeklyLimit,
        lastResetAt: item.last_reset_at,
        nextResetAt: item.next_reset_at,
        startAt: item.start_at,
        expiresAt: item.expires_at,
        isActive: item.is_active,
        createdAt: item.created_at,
      })),
    },

    performance: {
      totalViews:
        boostStats?.total_views ?? 0,

      totalLikes:
        boostStats?.total_likes ?? 0,

      totalInterests:
        boostStats?.total_interests ?? 0,

      totalReach:
        boostStats?.total_reach ?? 0,

      totalImpressions:
        boostStats?.total_impressions ?? 0,

      totalMatches:
        boostStats?.total_matches ?? 0,

      totalSuperlikes:
        boostStats?.total_superlikes ?? 0,

      totalBoostMinutes:
        boostStats?.total_boost_minutes ?? 0,

      lastBoostAt:
        boostStats?.last_boost_at ?? null,
    },

    transactions: transactions.map((item) => ({
      id: item.id,
      type: item.type,
      quantity: item.quantity,
      unit: "BOOSTS",

      balanceAfter: item.boostBalanceAfter,

      purchaseId: item.purchaseId,

      paymentMethod:
        item.purchase?.paymentMethod ??
        (
          item.type === "PACKAGE_CREDIT"
            ? "PACKAGE"
            : null
        ),

      amount: item.purchase
        ? toNumber(item.purchase.amount)
        : null,

      paymentReference:
        item.purchase?.paymentId ?? null,

      createdAt: item.createdAt,
    })),

    purchases: purchases.map((item) => ({
      ...item,
      amount: toNumber(item.amount),
    })),

    usage: boostUsages.map((item) => ({
      id: item.id,
      userBoostId: item.user_boost_id,
      displayName: item.display_name,
      boostType: item.boost_type,
      duration: item.duration,
      startedAt: item.started_at,
      endedAt: item.ended_at,
      expectedEndAt: item.expected_end_at,
      isActive: item.is_active,
      totalViews: item.total_views,
      totalLikes: item.total_likes,
      totalInterests: item.total_interests,
      totalReach: item.total_reach,
    })),

    pagination: buildPagination(
      page,
      limit,
      totalItems,
    ),
  };
};

// ==========================================
// SECTION 5 - DATE PLANS WALLET
// ==========================================

const getDatePlansWallet = async (
  userId: string,
  query: AdminUserWalletQuery,
) => {
  const {
    page,
    limit,
    transactionType,
    startDate,
    endDate,
  } = query;

  const skip = (page - 1) * limit;

  const where: Prisma.DatePlanTransactionWhereInput = {
    userId,
  };

  if (transactionType) {
    where.type =
      transactionType as DatePlanTransactionType;
  }

  const dateFilter = buildDateFilter(
    startDate,
    endDate,
  );

  if (dateFilter) {
    where.createdAt = dateFilter;
  }

  const [
    stats,
    transactions,
    totalItems,
    purchases,
    createdPlansCount,
    hostedCount,
    joinedCount,
    confirmedDates,
  ] = await Promise.all([
    // Date plan balance

    prisma.datePlanUserStats.findUnique({
      where: { userId },
    }),

    // Date plan transactions

    prisma.datePlanTransaction.findMany({
      where,
      skip,
      take: limit,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      include: {
        purchase: {
          select: {
            id: true,
            quantity: true,
            amount: true,
            paymentMethod: true,
            paymentId: true,
            walletTransactionId: true,
          },
        },
      },
    }),

    // Transaction count

    prisma.datePlanTransaction.count({
      where,
    }),

    // Date plan purchases

    prisma.datePlanPurchase.findMany({
      where: { userId },
      take: 20,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        quantity: true,
        amount: true,
        paymentMethod: true,
        paymentId: true,
        walletTransactionId: true,
        createdAt: true,
      },
    }),

    // Total created date plans

    prisma.datePlan.count({
      where: {
        userId,
        status: {
          not: "DRAFT",
        },
      },
    }),

    // Hosted confirmed dates

    prisma.dateConfirmed.count({
      where: {
        hostUserId: userId,
        status: {
          in: ["UPCOMING", "COMPLETED"],
        },
      },
    }),

    // Joined confirmed dates

    prisma.dateConfirmed.count({
      where: {
        participantId: userId,
        status: {
          in: ["UPCOMING", "COMPLETED"],
        },
      },
    }),

    // Confirmed date history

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
      },
      take: 20,
      orderBy: {
        eventDateTime: "desc",
      },
      select: {
        id: true,
        planId: true,
        hostUserId: true,
        participantId: true,
        title: true,
        venueName: true,
        venueAddress: true,
        eventDateTime: true,
        status: true,
        createdAt: true,

        host: {
          select: {
            id: true,
            full_name: true,
          },
        },

        participant: {
          select: {
            id: true,
            full_name: true,
          },
        },
      },
    }),
  ]);

  return {
    summary: {
      balance: stats?.balance ?? 0,

      totalDatePlans:
        stats?.totalDatePlan ?? 0,

      purchasedDatePlans:
        stats?.purchasedDataPlan ?? 0,

      totalDatePlansUsed:
        stats?.totalDetePlanUsed ?? 0,

      weeklyLimit:
        stats?.weeklyLimit ?? 0,

      createdPlans: createdPlansCount,
      hosted: hostedCount,
      joined: joinedCount,
    },

    balanceDetails: stats
      ? {
          id: stats.id,

          totalDatePlans:
            stats.totalDatePlan,

          balance:
            stats.balance,

          purchasedDatePlans:
            stats.purchasedDataPlan,

          totalDatePlansUsed:
            stats.totalDetePlanUsed,

          weeklyLimit:
            stats.weeklyLimit,

          lastResetAt: stats.lastResetAt,
          nextResetAt: stats.nextResetAt,
          createdAt: stats.createdAt,
          updatedAt: stats.updatedAt,
        }
      : null,

    transactions: transactions.map((item) => ({
      id: item.id,
      type: item.type,
      quantity: item.quantity,
      unit: "DATE_PLANS",

      balanceAfter: item.balanceAfter,

      purchaseId: item.purchaseId,
      referenceId: item.referenceId,
      description: item.description,

      paymentMethod:
        item.purchase?.paymentMethod ??
        (
          item.type === "PACKAGE_CREDIT"
            ? "PACKAGE"
            : null
        ),

      amount: item.purchase
        ? toNumber(item.purchase.amount)
        : null,

      paymentReference:
        item.purchase?.paymentId ?? null,

      createdAt: item.createdAt,
    })),

    purchases: purchases.map((item) => ({
      ...item,
      amount: toNumber(item.amount),
    })),

    usage: confirmedDates.map((item) => ({
      id: item.id,
      planId: item.planId,
      title: item.title,

      role:
        item.hostUserId === userId
          ? "HOST"
          : "PARTICIPANT",

      venueName: item.venueName,
      venueAddress: item.venueAddress,
      eventDateTime: item.eventDateTime,
      status: item.status,

      host: {
        id: item.host.id,
        fullName: item.host.full_name,
      },

      participant: {
        id: item.participant.id,
        fullName: item.participant.full_name,
      },

      createdAt: item.createdAt,
    })),

    pagination: buildPagination(
      page,
      limit,
      totalItems,
    ),
  };
};

// ==========================================
// MAIN - ADMIN USER WALLET SERVICE
// ==========================================

export const getAdminUserWallet = async (
  userId: string,
  query: AdminUserWalletQuery,
) => {
  // ========================================
  // STEP 1 - CHECK USER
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
  // STEP 2 - GET SELECTED WALLET DETAILS
  // ========================================

  const getWalletDetails = () => {
    switch (query.subType) {
      case "coins":
        return getCoinsWallet(
          userId,
          query,
        );

      case "roses":
        return getRosesWallet(
          userId,
          query,
        );

      case "compliments":
        return getComplimentsWallet(
          userId,
          query,
        );

      case "boosts":
        return getBoostsWallet(
          userId,
          query,
        );

      case "date_plans":
        return getDatePlansWallet(
          userId,
          query,
        );

      default:
        throw new Error(
          "Invalid wallet subType",
        );
    }
  };

  // ========================================
  // STEP 3 - FETCH BALANCES AND DETAILS
  // ========================================

  const [balances, walletDetails] =
    await Promise.all([
      getAllWalletBalances(userId),
      getWalletDetails(),
    ]);

  // ========================================
  // STEP 4 - FINAL RESPONSE
  // ========================================

  return {
    id: user.id,
    fullName: user.full_name,

    type: "wallet",
    subType: query.subType,

    balances,

    ...walletDetails,
  };
};