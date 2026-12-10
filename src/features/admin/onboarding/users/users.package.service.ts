import {
  PackageStatus,
  PaymentPurpose,
  PaymentStatus,
} from "@prisma/client";


import type {
  AdminMembershipTier,
  AdminMembershipTierItem,
  AdminPackageCreditItem,
  GetAdminUserPackageInput,
} from "./users.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// CONSTANTS
// ==========================================

const PACKAGE_DISPLAY_NAMES: Record<
  AdminMembershipTier,
  string
> = {
  FREE: "Free",
  PREMIUM: "Premium+",
  VIP: "VIP",
  VIP_ELITE: "VIP Elite",
};

const WEEKLY_PERK_CODES = [
  "ROSES",
  "WEEKLY_COMPLIMENTS",
  "WEEKLY_BOOSTS",
  "WEEKLY_DATE_PLANS",
];

const HISTORY_LIMIT = 20;

// ==========================================
// HELPER - CONVERT DECIMAL
// ==========================================

const toNumber = (
  value: unknown,
): number => {
  if (value === null || value === undefined) {
    return 0;
  }

  return Number(value);
};

// ==========================================
// HELPER - NULLABLE DECIMAL
// ==========================================

const toNullableNumber = (
  value: unknown,
): number | null => {
  if (value === null || value === undefined) {
    return null;
  }

  return Number(value);
};

// ==========================================
// HELPER - PACKAGE DISPLAY NAME
// ==========================================

const getPackageDisplayName = (
  name: AdminMembershipTier,
): string => {
  return PACKAGE_DISPLAY_NAMES[name] ?? name;
};

// ==========================================
// HELPER - PAYMENT STATUS LABEL
// ==========================================

const getPaymentStatusLabel = (
  status: PaymentStatus,
): string => {
  switch (status) {
    case PaymentStatus.COMPLETED:
      return "Paid";

    case PaymentStatus.PENDING:
      return "Pending";

    case PaymentStatus.PROCESSING:
      return "Processing";

    case PaymentStatus.FAILED:
      return "Failed";

    case PaymentStatus.REFUNDED:
      return "Refunded";

    case PaymentStatus.CANCELLED:
      return "Cancelled";

    default:
      return status;
  }
};

// ==========================================
// HELPER - LATEST DATE
// ==========================================

const getLatestDate = (
  dates: (Date | null | undefined)[],
): Date | null => {
  const validDates = dates.filter(
    (date): date is Date => date instanceof Date,
  );

  if (!validDates.length) {
    return null;
  }

  return new Date(
    Math.max(
      ...validDates.map((date) => date.getTime()),
    ),
  );
};

// ==========================================
// HELPER - EARLIEST DATE
// ==========================================

const getEarliestDate = (
  dates: (Date | null | undefined)[],
): Date | null => {
  const validDates = dates.filter(
    (date): date is Date => date instanceof Date,
  );

  if (!validDates.length) {
    return null;
  }

  return new Date(
    Math.min(
      ...validDates.map((date) => date.getTime()),
    ),
  );
};

// ==========================================
// GET ADMIN USER PACKAGE
// ==========================================

export const getAdminUserPackageService = async (
  input: GetAdminUserPackageInput,
) => {
  const { userId, page, limit } = input;

  const now = new Date();
  const skip = (page - 1) * limit;

  // ==========================================
  // STEP 1 - VALIDATE USER
  // ==========================================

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

  // ==========================================
  // STEP 2 - FETCH ACTIVE PACKAGE
  // ==========================================

  const activeUserPackage =
    await prisma.userPackage.findFirst({
      where: {
        user_id: userId,

        status: PackageStatus.ACTIVE,

        startDate: {
          lte: now,
        },

        OR: [
          {
            endDate: {
              gt: now,
            },
          },
          {
            endDate: null,

            price: {
              billingCycle: "LIFETIME",
            },
          },
        ],
      },

      include: {
        package: true,

        currentPackage: true,

        price: true,

        inAppPurchases: {
          orderBy: {
            createdAt: "desc",
          },

          take: 1,

          select: {
            id: true,
            platform: true,
            productId: true,
            transactionId: true,
            storeStatus: true,
            purchaseDate: true,
            expiryDate: true,
            autoRenew: true,
            verifiedAt: true,
          },
        },
      },

      orderBy: {
        startDate: "desc",
      },
    });

  // ==========================================
  // STEP 3 - RESOLVE CURRENT MEMBERSHIP
  // ==========================================

  const effectivePackage =
    activeUserPackage?.currentPackage ??
    activeUserPackage?.package ??
    null;

  const currentTier: AdminMembershipTier =
    effectivePackage?.name ?? "FREE";

  const currentPackageId =
    effectivePackage?.id ?? null;

  // ==========================================
  // STEP 4 - FETCH MEMBERSHIP TIERS
  // ==========================================

  const availablePackages =
    await prisma.package.findMany({
      where: {
        active: true,
      },

      include: {
        prices: {
          where: {
            active: true,
          },

          orderBy: [
            {
              months: "asc",
            },
            {
              price: "asc",
            },
          ],
        },
      },

      orderBy: {
        sortOrder: "asc",
      },
    });

  const membershipTiers: AdminMembershipTierItem[] = [
    {
      id: null,
      name: "FREE",
      displayName: "Free",
      slug: "free",
      badgeLabel: null,
      tagline: null,
      description: null,
      isCurrent: currentTier === "FREE",
      prices: [],
    },

    ...availablePackages.map((item) => ({
      id: item.id,

      name: item.name,

      displayName: getPackageDisplayName(
        item.name,
      ),

      slug: item.slug,

      badgeLabel: item.badgeLabel,

      tagline: item.tagline,

      description: item.description,

      isCurrent: item.id === currentPackageId,

      prices: item.prices.map((price) => ({
        id: price.id,

        billingCycle: price.billingCycle,

        months: price.months,

        price: toNumber(price.price),

        originalPrice: toNullableNumber(
          price.originalPrice,
        ),

        discountPercent:
          price.discountPercent,

        isHighlighted: price.isHighlighted,
      })),
    })),
  ];

  // ==========================================
  // STEP 5 - ACTIVE PACKAGE RESPONSE
  // ==========================================

  const storePurchase =
    activeUserPackage?.inAppPurchases[0] ??
    null;

  const autoRenew =
    storePurchase?.autoRenew ??
    activeUserPackage?.autoRenew ??
    false;

  const activePackage =
    activeUserPackage && effectivePackage
      ? {
          id: activeUserPackage.id,

          packageId: effectivePackage.id,

          purchasedPackageId:
            activeUserPackage.packageId,

          currentPackageId:
            activeUserPackage.currentPackageId,

          priceId: activeUserPackage.priceId,

          name: effectivePackage.name,

          displayName: getPackageDisplayName(
            effectivePackage.name,
          ),

          purchasedPackageName:
            activeUserPackage.package.name,

          slug: effectivePackage.slug,

          badgeLabel:
            effectivePackage.badgeLabel,

          tagline: effectivePackage.tagline,

          description:
            effectivePackage.description,

          status: activeUserPackage.status,

          billingCycle:
            activeUserPackage.price.billingCycle,

          months:
            activeUserPackage.price.months,

          purchasePrice: toNumber(
            activeUserPackage.purchasePrice,
          ),

          purchaseOriginalPrice:
            toNullableNumber(
              activeUserPackage.purchaseOriginalPrice,
            ),

          purchaseDiscount:
            activeUserPackage.purchaseDiscount,

          startDate:
            activeUserPackage.startDate,

          endDate:
            activeUserPackage.endDate,

          autoRenew,

          nextRenewalDate:
            autoRenew
              ? activeUserPackage.endDate
              : null,

          paymentId:
            activeUserPackage.paymentId,

          paymentPlatform:
            storePurchase?.platform ?? null,

          autoRenewCancelReason:
            activeUserPackage.autoRenewCancelReason,

          autoRenewCancelledAt:
            activeUserPackage.autoRenewCancelledAt,

          inAppPurchase: storePurchase,

          createdAt:
            activeUserPackage.createdAt,

          updatedAt:
            activeUserPackage.updatedAt,
        }
      : null;

  // ==========================================
  // STEP 6 - FETCH BILLING HISTORY
  // ==========================================

  const paymentWhere = {
    userId,
    purpose: PaymentPurpose.PACKAGE,
  };

  const [
    paymentRecords,
    totalPayments,
    paymentStatusGroups,
    completedPaymentAmount,
  ] = await Promise.all([
    prisma.payment.findMany({
      where: paymentWhere,

      select: {
        id: true,
        payment_id: true,
        transactionId: true,
        amount: true,
        currency: true,
        status: true,
        purpose: true,
        packagePriceId: true,
        referenceId: true,
        paidAt: true,
        created_at: true,

        inAppPurchase: {
          select: {
            platform: true,
            productId: true,
            transactionId: true,
            storeStatus: true,
            purchaseDate: true,
            expiryDate: true,
            autoRenew: true,
          },
        },

        UserPackage: {
          select: {
            id: true,

            package: {
              select: {
                id: true,
                name: true,
                badgeLabel: true,
              },
            },

            price: {
              select: {
                billingCycle: true,
                months: true,
              },
            },
          },

          orderBy: {
            createdAt: "desc",
          },

          take: 1,
        },
      },

      orderBy: [
        {
          created_at: "desc",
        },
        {
          id: "desc",
        },
      ],

      skip,
      take: limit,
    }),

    prisma.payment.count({
      where: paymentWhere,
    }),

    prisma.payment.groupBy({
      by: ["status"],

      where: paymentWhere,

      _count: {
        status: true,
      },

      orderBy: {
        status: "asc",
      },
    }),

    prisma.payment.aggregate({
      where: {
        ...paymentWhere,
        status: PaymentStatus.COMPLETED,
      },

      _sum: {
        amount: true,
      },
    }),
  ]);

  // ==========================================
  // STEP 7 - RESOLVE PAYMENT PACKAGE DETAILS
  // ==========================================

  const paymentPriceIds = [
    ...new Set(
      paymentRecords
        .map((item) => item.packagePriceId)
        .filter(
          (id): id is string =>
            typeof id === "string",
        ),
    ),
  ];

  const paymentPrices =
    paymentPriceIds.length > 0
      ? await prisma.packagePrice.findMany({
          where: {
            id: {
              in: paymentPriceIds,
            },
          },

          select: {
            id: true,
            billingCycle: true,
            months: true,

            package: {
              select: {
                id: true,
                name: true,
                badgeLabel: true,
              },
            },
          },
        })
      : [];

  const paymentPriceMap = new Map(
    paymentPrices.map((item) => [
      item.id,
      item,
    ]),
  );

  // ==========================================
  // STEP 8 - BILLING SUMMARY
  // ==========================================

  const getPaymentCount = (
    status: PaymentStatus,
  ): number => {
    const item = paymentStatusGroups.find(
      (group) => group.status === status,
    );

    if (
      !item ||
      !item._count ||
      typeof item._count !== "object"
    ) {
      return 0;
    }

    return item._count.status ?? 0;
  };

  const billingSummary = {
    totalSpent: toNumber(
      completedPaymentAmount._sum.amount,
    ),

    currency: "INR",

    totalPayments,

    successfulPayments: getPaymentCount(
      PaymentStatus.COMPLETED,
    ),

    failedPayments: getPaymentCount(
      PaymentStatus.FAILED,
    ),

    pendingPayments: getPaymentCount(
      PaymentStatus.PENDING,
    ),

    processingPayments: getPaymentCount(
      PaymentStatus.PROCESSING,
    ),

    refundedPayments: getPaymentCount(
      PaymentStatus.REFUNDED,
    ),

    cancelledPayments: getPaymentCount(
      PaymentStatus.CANCELLED,
    ),
  };

  // ==========================================
  // STEP 9 - BILLING HISTORY RESPONSE
  // ==========================================

  const billingHistory = paymentRecords.map(
    (payment) => {
      const subscription =
        payment.UserPackage[0] ?? null;

      const packagePrice =
        payment.packagePriceId
          ? paymentPriceMap.get(
              payment.packagePriceId,
            )
          : null;

      const packageDetails =
        subscription?.package ??
        packagePrice?.package ??
        null;

      return {
        id: payment.id,

        paymentId: payment.payment_id,

        transactionId:
          payment.transactionId ??
          payment.inAppPurchase?.transactionId ??
          null,

        subscriptionId:
          subscription?.id ?? null,

        packageId:
          packageDetails?.id ?? null,

        packageName:
          packageDetails?.name ?? null,

        displayName: packageDetails
          ? getPackageDisplayName(
              packageDetails.name,
            )
          : null,

        badgeLabel:
          packageDetails?.badgeLabel ?? null,

        billingCycle:
          subscription?.price.billingCycle ??
          packagePrice?.billingCycle ??
          null,

        months:
          subscription?.price.months ??
          packagePrice?.months ??
          null,

        amount: toNumber(payment.amount),

        currency: payment.currency,

        status: payment.status,

        statusLabel: getPaymentStatusLabel(
          payment.status,
        ),

        paymentPlatform:
          payment.inAppPurchase?.platform ??
          null,

        storeStatus:
          payment.inAppPurchase?.storeStatus ??
          null,

        productId:
          payment.inAppPurchase?.productId ??
          null,

        paidAt: payment.paidAt,

        createdAt: payment.created_at,
      };
    },
  );

  // ==========================================
  // STEP 10 - FETCH PACKAGE BENEFITS
  // ==========================================

  const packageLimits = currentPackageId
    ? await prisma.planLimit.findMany({
        where: {
          packageId: currentPackageId,

          feature: {
            active: true,
          },
        },

        include: {
          feature: true,
        },

        orderBy: {
          feature: {
            sortOrder: "asc",
          },
        },
      })
    : [];

  // ==========================================
  // STEP 11 - FETCH USER FEATURE USAGE
  // ==========================================

  const featureIds = packageLimits.map(
    (item) => item.featureId,
  );

  const userFeatureUsage =
    featureIds.length > 0
      ? await prisma.userPlanUsage.findMany({
          where: {
            userId,

            featureId: {
              in: featureIds,
            },
          },
        })
      : [];

  const usageMap = new Map(
    userFeatureUsage.map((item) => [
      item.featureId,
      item,
    ]),
  );

  // ==========================================
  // STEP 12 - PACKAGE BENEFITS RESPONSE
  // ==========================================

  const packageBenefits = packageLimits.map(
    (item) => {
      const usage = usageMap.get(
        item.featureId,
      );

      const isWalletPerk =
        WEEKLY_PERK_CODES.includes(
          item.feature.code,
        );

      const isUsageExpired =
        item.resetPeriod !== "NONE" &&
        usage !== undefined &&
        usage.resetAt <= now;

      const used = isUsageExpired
        ? 0
        : usage?.used ?? 0;

      const remaining =
        !item.enabled
          ? 0
          : item.unlimited ||
              item.limit === null ||
              isWalletPerk
            ? null
            : Math.max(
                item.limit - used,
                0,
              );

      return {
        id: item.id,

        featureId: item.featureId,

        category: item.feature.category,

        code: item.feature.code,

        slug: item.feature.slug,

        title: item.feature.title,

        description:
          item.feature.description,

        icon: item.feature.icon,

        enabled: item.enabled,

        unlimited: item.unlimited,

        limit: item.limit,

        resetPeriod: item.resetPeriod,

        isWalletPerk,

        used: isWalletPerk ? null : used,

        remaining,

        resetAt: usage?.resetAt ?? null,

        lastUsedAt:
          usage?.lastUsedAt ?? null,
      };
    },
  );

  // ==========================================
  // STEP 13 - FETCH WALLET PERK BALANCES
  // ==========================================

  const [
    roseBalance,
    complimentBalance,
    boostBalances,
    datePlanBalance,
  ] = await Promise.all([
    prisma.userRoseBalance.findUnique({
      where: {
        userId,
      },
    }),

    prisma.userComplimentBalance.findUnique({
      where: {
        userId,
      },
    }),

    prisma.userBoost.findMany({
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

      select: {
        total_boosts: true,
        remaining_boosts: true,
        weeklyLimit: true,
        last_reset_at: true,
        next_reset_at: true,
      },
    }),

    prisma.datePlanUserStats.findUnique({
      where: {
        userId,
      },
    }),
  ]);

  // ==========================================
  // STEP 14 - NORMALIZE WALLET BALANCES
  // ==========================================

  const boostRemaining =
    boostBalances.reduce(
      (total, item) =>
        total + item.remaining_boosts,
      0,
    );

  const packageBoostBalances =
    boostBalances.filter(
      (item) => item.weeklyLimit > 0,
    );

  const perkBalanceMap: Record<
    string,
    {
      currentBalance: number;
      packageBalance: number | null;
      lastResetAt: Date | null;
      nextResetAt: Date | null;
    }
  > = {
    ROSES: {
      currentBalance:
        roseBalance?.totalRoses ?? 0,

      packageBalance:
        roseBalance?.freeRoses ?? 0,

      lastResetAt:
        roseBalance?.lastResetAt ?? null,

      nextResetAt:
        roseBalance?.nextResetAt ?? null,
    },

    WEEKLY_COMPLIMENTS: {
      currentBalance:
        complimentBalance?.totalCompliments ??
        0,

      packageBalance:
        complimentBalance?.freeCompliments ??
        0,

      lastResetAt:
        complimentBalance?.lastResetAt ??
        null,

      nextResetAt:
        complimentBalance?.nextResetAt ??
        null,
    },

    WEEKLY_BOOSTS: {
      currentBalance: boostRemaining,

      packageBalance: null,

      lastResetAt: getLatestDate(
        packageBoostBalances.map(
          (item) => item.last_reset_at,
        ),
      ),

      nextResetAt: getEarliestDate(
        packageBoostBalances.map(
          (item) => item.next_reset_at,
        ),
      ),
    },

    WEEKLY_DATE_PLANS: {
      currentBalance:
        datePlanBalance?.balance ?? 0,

      packageBalance: null,

      lastResetAt:
        datePlanBalance?.lastResetAt ?? null,

      nextResetAt:
        datePlanBalance?.nextResetAt ?? null,
    },
  };

  // ==========================================
  // STEP 15 - FETCH PACKAGE CREDIT HISTORY
  // ==========================================

  const creditWhere = {
    userId,
    type: "PACKAGE_CREDIT" as const,
  };

  const [
    roseCredits,
    complimentCredits,
    boostCredits,
    datePlanCredits,

    roseCreditTotal,
    complimentCreditTotal,
    boostCreditTotal,
    datePlanCreditTotal,
  ] = await Promise.all([
    prisma.roseTransaction.findMany({
      where: creditWhere,

      orderBy: {
        createdAt: "desc",
      },

      take: HISTORY_LIMIT,
    }),

    prisma.complimentTransaction.findMany({
      where: creditWhere,

      orderBy: {
        createdAt: "desc",
      },

      take: HISTORY_LIMIT,
    }),

    prisma.boostTransaction.findMany({
      where: creditWhere,

      orderBy: {
        createdAt: "desc",
      },

      take: HISTORY_LIMIT,
    }),

    prisma.datePlanTransaction.findMany({
      where: creditWhere,

      orderBy: {
        createdAt: "desc",
      },

      take: HISTORY_LIMIT,
    }),

    prisma.roseTransaction.aggregate({
      where: creditWhere,

      _sum: {
        quantity: true,
      },
    }),

    prisma.complimentTransaction.aggregate({
      where: creditWhere,

      _sum: {
        quantity: true,
      },
    }),

    prisma.boostTransaction.aggregate({
      where: creditWhere,

      _sum: {
        quantity: true,
      },
    }),

    prisma.datePlanTransaction.aggregate({
      where: creditWhere,

      _sum: {
        quantity: true,
      },
    }),
  ]);

  // ==========================================
  // STEP 16 - NORMALIZE CREDIT TRANSACTIONS
  // ==========================================

  const creditTransactions: AdminPackageCreditItem[] =
    [
      ...roseCredits.map((item) => ({
        transactionId: item.id,

        featureCode: "ROSES",

        title: "Roses",

        quantity: item.quantity,

        balanceAfter:
          item.roseBalanceAfter,

        creditedAt: item.createdAt,

        transactionType: item.type,
      })),

      ...complimentCredits.map((item) => ({
        transactionId: item.id,

        featureCode:
          "WEEKLY_COMPLIMENTS",

        title: "Compliments",

        quantity: item.quantity,

        balanceAfter:
          item.complimentBalanceAfter,

        creditedAt: item.createdAt,

        transactionType: item.type,
      })),

      ...boostCredits.map((item) => ({
        transactionId: item.id,

        featureCode: "WEEKLY_BOOSTS",

        title: "Profile Boosts",

        quantity: item.quantity,

        balanceAfter:
          item.boostBalanceAfter,

        creditedAt: item.createdAt,

        transactionType: item.type,
      })),

      ...datePlanCredits.map((item) => ({
        transactionId: item.id,

        featureCode:
          "WEEKLY_DATE_PLANS",

        title: "Date Now plans",

        quantity: item.quantity,

        balanceAfter:
          item.balanceAfter,

        creditedAt: item.createdAt,

        transactionType: item.type,
      })),
    ];

  creditTransactions.sort(
    (a, b) =>
      b.creditedAt.getTime() -
      a.creditedAt.getTime(),
  );

  // ==========================================
  // STEP 17 - TOTAL PACKAGE CREDITS
  // ==========================================

  const totalCreditMap: Record<
    string,
    number
  > = {
    ROSES:
      roseCreditTotal._sum.quantity ?? 0,

    WEEKLY_COMPLIMENTS:
      complimentCreditTotal._sum.quantity ??
      0,

    WEEKLY_BOOSTS:
      boostCreditTotal._sum.quantity ?? 0,

    WEEKLY_DATE_PLANS:
      datePlanCreditTotal._sum.quantity ?? 0,
  };

  // ==========================================
  // STEP 18 - WEEKLY PLAN PERKS
  // ==========================================

  const weeklyPerks = packageLimits
    .filter(
      (item) =>
        item.enabled &&
        item.resetPeriod === "WEEKLY" &&
        WEEKLY_PERK_CODES.includes(
          item.feature.code,
        ),
    )
    .map((item) => {
      const code = item.feature.code;

      const balance = perkBalanceMap[code];

      const lastCredit =
        creditTransactions.find(
          (transaction) =>
            transaction.featureCode === code,
        );

      const lastCreditAt =
        lastCredit?.creditedAt ?? null;

      const lastResetAt =
        balance?.lastResetAt ?? null;

      const nextResetAt =
        balance?.nextResetAt ?? null;

      const creditedThisPeriod =
        lastCreditAt !== null &&
        lastResetAt !== null &&
        nextResetAt !== null &&
        lastCreditAt >= lastResetAt &&
        lastCreditAt <= now &&
        now < nextResetAt;

      return {
        id: item.id,

        featureId: item.featureId,

        code,

        title: item.feature.title,

        icon: item.feature.icon,

        description:
          item.feature.description,

        enabled: item.enabled,

        unlimited: item.unlimited,

        weeklyLimit: item.unlimited
          ? null
          : item.limit,

        requiresAutoCredit:
          !item.unlimited &&
          (item.limit ?? 0) > 0,

        resetPeriod: item.resetPeriod,

        currentBalance:
          balance?.currentBalance ?? 0,

        packageBalance:
          balance?.packageBalance ?? null,

        lastCreditAt,

        lastResetAt,

        nextResetAt,

        creditedThisPeriod,

        totalCredited:
          totalCreditMap[code] ?? 0,
      };
    });

  // ==========================================
  // STEP 19 - CREDIT SUMMARY
  // ==========================================

  const finiteWeeklyPerks =
    weeklyPerks.filter(
      (item) => item.requiresAutoCredit,
    );

  const creditedPerksCount =
    finiteWeeklyPerks.filter(
      (item) => item.creditedThisPeriod,
    ).length;

  const creditSummary = {
    totalWeeklyPerks:
      finiteWeeklyPerks.length,

    creditedPerksCount,

    creditedThisPeriod:
      finiteWeeklyPerks.length > 0 &&
      creditedPerksCount ===
        finiteWeeklyPerks.length,

    lastCreditAt: getLatestDate(
      weeklyPerks.map(
        (item) => item.lastCreditAt,
      ),
    ),

    nextResetAt: getEarliestDate(
      finiteWeeklyPerks.map(
        (item) => item.nextResetAt,
      ),
    ),

    totalCredited: {
      roses: totalCreditMap.ROSES,

      compliments:
        totalCreditMap.WEEKLY_COMPLIMENTS,

      boosts:
        totalCreditMap.WEEKLY_BOOSTS,

      datePlans:
        totalCreditMap.WEEKLY_DATE_PLANS,
    },

    currentBalance: {
      roses:
        perkBalanceMap.ROSES.currentBalance,

      compliments:
        perkBalanceMap.WEEKLY_COMPLIMENTS
          .currentBalance,

      boosts:
        perkBalanceMap.WEEKLY_BOOSTS
          .currentBalance,

      datePlans:
        perkBalanceMap.WEEKLY_DATE_PLANS
          .currentBalance,
    },
  };

  // ==========================================
  // STEP 20 - RECENT PACKAGE CREDITS
  // ==========================================

  const recentCredits =
    creditTransactions.slice(
      0,
      HISTORY_LIMIT,
    );

  // ==========================================
  // STEP 21 - SUBSCRIPTION HISTORY
  // ==========================================

  const [
    subscriptionRecords,
    totalSubscriptions,
  ] = await Promise.all([
    prisma.userPackage.findMany({
      where: {
        user_id: userId,
      },

      include: {
        package: {
          select: {
            id: true,
            name: true,
            slug: true,
            badgeLabel: true,
          },
        },

        currentPackage: {
          select: {
            id: true,
            name: true,
          },
        },

        price: {
          select: {
            id: true,
            billingCycle: true,
            months: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: HISTORY_LIMIT,
    }),

    prisma.userPackage.count({
      where: {
        user_id: userId,
      },
    }),
  ]);

  const subscriptionHistory =
    subscriptionRecords.map((item) => {
      const isExpired =
        item.status === PackageStatus.ACTIVE &&
        item.endDate !== null &&
        item.endDate <= now;

      return {
        id: item.id,

        packageId: item.packageId,

        packageName: item.package.name,

        displayName: getPackageDisplayName(
          item.package.name,
        ),

        badgeLabel: item.package.badgeLabel,

        currentPackageId:
          item.currentPackageId,

        currentPackageName:
          item.currentPackage?.name ?? null,

        priceId: item.priceId,

        billingCycle:
          item.price.billingCycle,

        months: item.price.months,

        purchasePrice: toNumber(
          item.purchasePrice,
        ),

        originalPrice: toNullableNumber(
          item.purchaseOriginalPrice,
        ),

        discount: item.purchaseDiscount,

        startDate: item.startDate,

        endDate: item.endDate,

        status: isExpired
          ? PackageStatus.EXPIRED
          : item.status,

        storedStatus: item.status,

        isCurrent:
          item.id === activeUserPackage?.id,

        autoRenew: item.autoRenew,

        paymentId: item.paymentId,

        cancelReason:
          item.autoRenewCancelReason,

        autoRenewCancelledAt:
          item.autoRenewCancelledAt,

        createdAt: item.createdAt,

        updatedAt: item.updatedAt,
      };
    });

  // ==========================================
  // STEP 22 - FINAL RESPONSE
  // ==========================================

  return {
    id: user.id,

    fullName: user.full_name,

    type: "package" as const,

    currentTier,

    currentTierLabel:
      getPackageDisplayName(currentTier),

    // SECTION 1
    membershipTiers,

    // SECTION 2
    activePackage,

    // SECTION 3
    billingSummary,

    billingHistory,

    // SECTION 4
    packageBenefits,

    // SECTION 5
    weeklyPerks,

    creditSummary,

    // SECTION 6
    recentCredits,

    // SECTION 7
    subscriptionHistory,

    subscriptionSummary: {
      totalSubscriptions,

      hasActivePackage:
        activeUserPackage !== null,
    },

    // BILLING PAGINATION
    pagination: {
      page,

      limit,

      totalItems: totalPayments,

      totalPages: Math.ceil(
        totalPayments / limit,
      ),

      hasNextPage:
        skip + limit < totalPayments,

      hasPreviousPage: page > 1,
    },
  };
};