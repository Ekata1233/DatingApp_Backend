import {
  Prisma,
  BusinessStatus,
  PartnerStatus,
} from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import {
  OrganizerServiceError,
} from "./organizer.types";

import type {
  GetAllOrganizersQuery,
} from "./organizer.types";

// ==========================================
// ORGANIZER LIST SELECT
// ==========================================

// ==========================================
// ORGANIZER LIST SELECT
// ==========================================

const organizerListSelect = {
  id: true,
  partnerId: true,

  // ========================================
  // BUSINESS INFORMATION
  // ========================================

  legalName: true,
  tradeName: true,
  brandName: true,
  logoUrl: true,
  constitution: true,

  // ========================================
  // BUSINESS STATUS
  // ========================================

  status: true,

  // ========================================
  // BUSINESS LOCATION
  // ========================================

  principalPlace: true,
  state: true,
  registeredSince: true,

  // ========================================
  // ONBOARDING
  // ========================================

  onboardingStep: true,
  onboardingCompleted: true,

  // ========================================
  // VERIFICATION STATUS
  // ========================================

  gstVerificationStatus: true,
  panVerificationStatus: true,
  mcaVerificationStatus: true,
  authorizationStatus: true,

  // ========================================
  // EVENT PARTNER INFORMATION
  // ========================================

  partner: {
    select: {
      id: true,
      fullName: true,
      email: true,
      phoneNumber: true,
      profilePhoto: true,
      accountStatus: true,
      deletedAt: true,
      lastLoginAt: true,
      lastActiveAt: true,
    },
  },

  // ========================================
  // TIMESTAMPS
  // ========================================

  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BusinessDetailsSelect;

// ==========================================
// ORGANIZER DETAILS SELECT
// ==========================================

const organizerDetailsSelect = {
  id: true,

  partnerId: true,

  // ========================================
  // BUSINESS INFORMATION
  // ========================================

  legalName: true,

  tradeName: true,

  brandName: true,

  constitution: true,

  registeredSince: true,

  // ========================================
  // GST VERIFICATION
  // ========================================

  hasGst: true,

  gstNumber: true,

  gstStatus: true,

  gstVerificationStatus: true,

  gstVerifiedAt: true,

  // ========================================
  // PAN VERIFICATION
  // ========================================

  panLastFour: true,

  panName: true,

  panStatus: true,

  panCategory: true,

  panVerificationStatus: true,

  panVerifiedAt: true,

  isAadhaarLinked: true,

  // ========================================
  // MCA / REGISTRATION VERIFICATION
  // ========================================

  registrationType: true,

  registrationNumber: true,

  incorporationDate: true,

  companyStatus: true,

  mcaVerificationStatus: true,

  mcaVerifiedAt: true,

  // ========================================
  // BUSINESS ADDRESS
  // ========================================

  principalPlace: true,

  state: true,

  registeredPincode: true,

  // ========================================
  // REPRESENTATIVE DETAILS
  // ========================================

  representativeName: true,

  designation: true,

  isMcaNameMatched: true,

  authorizationStatus: true,

  businessConfirmedAt: true,

  // ========================================
  // BRAND PROFILE
  // ========================================

  logoUrl: true,

  coverPhotoUrl: true,

  tagline: true,

  description: true,

  instagramUrl: true,

  website: true,

  hostingSince: true,

  // ========================================
  // ONBOARDING
  // ========================================

  onboardingStep: true,

  onboardingCompleted: true,

  // ========================================
  // BUSINESS STATUS
  // ========================================

  status: true,

  submittedAt: true,

  approvedAt: true,

  activatedAt: true,

  rejectedAt: true,

  rejectionReason: true,

  createdAt: true,

  updatedAt: true,

  // ========================================
  // ORGANIZER PERSONAL DETAILS
  // ========================================

  partner: {
    select: {
      id: true,

      fullName: true,

      phoneNumber: true,

      isPhoneVerified: true,

      phoneVerifiedAt: true,

      email: true,

      isEmailVerified: true,

      emailVerifiedAt: true,

      gender: true,

      languages: true,

      profilePhoto: true,

      whatsappUpdates: true,

      accountStatus: true,

      lastLoginAt: true,

      lastActiveAt: true,

      deletedAt: true,

      createdAt: true,

      updatedAt: true,

      _count: {
        select: {
          businesses: true,

          hosts: true,

          signedAgreements: true,

          consents: true,
        },
      },
    },
  },

  // ========================================
  // RECENT EVENTS
  // ========================================

  events: {
    where: {
      isDeleted: false,

      deletedAt: null,
    },

    orderBy: {
      createdAt: "desc",
    },

    take: 20,

    select: {
      id: true,

      title: true,

      eventDurationType: true,

      tripType: true,

      status: true,

      visibility: true,

      totalCapacity: true,

      averageRating: true,

      totalReviews: true,

      publishedAt: true,

      createdAt: true,

      photos: {
        where: {
          photoType: "EVENT",
        },

        orderBy: {
          sortOrder: "asc",
        },

        take: 1,

        select: {
          photoUrl: true,
        },
      },

      _count: {
        select: {
          bookings: true,

          reviews: true,

          likes: true,
        },
      },
    },
  },

  // ========================================
  // HOST DETAILS
  // ========================================

  hosts: {
    take: 20,

    orderBy: {
      createdAt: "desc",
    },

    select: {
      id: true,

      fullName: true,

      phoneNumber: true,

      email: true,

      gender: true,

      languages: true,

      partner: {
        select: {
          profilePhoto: true,

          accountStatus: true,
        },
      },

      _count: {
        select: {
          assignedEvents: true,

          primaryHostedEvents: true,
        },
      },
    },
  },

  // ========================================
  // RELATED RECORD COUNTS
  // ========================================

  _count: {
    select: {
      events: {
        where: {
          isDeleted: false,

          deletedAt: null,
        },
      },

      hosts: true,

      bankDetails: true,

      agreements: true,

      consents: true,

      reviews: true,

      venues: true,

      businessReviews: true,
    },
  },
} satisfies Prisma.BusinessDetailsSelect;

// ==========================================
// ORGANIZER VERIFICATION SUMMARY
// ==========================================

type VerificationInput = {
  hasGst: boolean | null;

  gstVerificationStatus: string;

  panVerificationStatus: string;

  mcaVerificationStatus: string;

  authorizationStatus: string;
};

const getVerificationSummary = (
  business: VerificationInput,
) => {
  return {
    gst: {
      isApplicable: business.hasGst,

      status: business.gstVerificationStatus,

      isVerified:
        business.gstVerificationStatus ===
        "VERIFIED",
    },

    pan: {
      status: business.panVerificationStatus,

      isVerified:
        business.panVerificationStatus ===
        "VERIFIED",
    },

    mca: {
      status: business.mcaVerificationStatus,

      isVerified:
        business.mcaVerificationStatus ===
        "VERIFIED",
    },

    authorization: {
      status: business.authorizationStatus,

      isVerified:
        business.authorizationStatus ===
        "VERIFIED",
    },
  };
};

// ==========================================
// BUILD ORGANIZER FILTERS
// ==========================================

const buildOrganizerWhere = (
  query: GetAllOrganizersQuery,
): Prisma.BusinessDetailsWhereInput => {
  const where: Prisma.BusinessDetailsWhereInput =
    {};

  // Business status filter

  if (query.status) {
    where.status = query.status;
  }

  // Organizer account status

  if (query.accountStatus) {
    where.partner = {
      is: {
        accountStatus: query.accountStatus,
      },
    };
  }

  // Constitution filter

  if (query.constitution) {
    where.constitution = query.constitution;
  }

  // Onboarding step

  if (query.onboardingStep) {
    where.onboardingStep =
      query.onboardingStep;
  }

  // Onboarding completed

  if (
    query.onboardingCompleted !== undefined
  ) {
    where.onboardingCompleted =
      query.onboardingCompleted;
  }

  // GST verification

  if (query.gstVerificationStatus) {
    where.gstVerificationStatus =
      query.gstVerificationStatus;
  }

  // PAN verification

  if (query.panVerificationStatus) {
    where.panVerificationStatus =
      query.panVerificationStatus;
  }

  // MCA verification

  if (query.mcaVerificationStatus) {
    where.mcaVerificationStatus =
      query.mcaVerificationStatus;
  }

  // Authorization verification

  if (query.authorizationStatus) {
    where.authorizationStatus =
      query.authorizationStatus;
  }

  // State filter

  if (query.state) {
    where.state = {
      contains: query.state,

      mode: "insensitive",
    };
  }

  // ========================================
  // SEARCH
  // ========================================

  const search = query.search?.trim();

  if (search) {
    where.OR = [
      {
        legalName: {
          contains: search,
          mode: "insensitive",
        },
      },

      {
        tradeName: {
          contains: search,
          mode: "insensitive",
        },
      },

      {
        brandName: {
          contains: search,
          mode: "insensitive",
        },
      },

      {
        gstNumber: {
          contains: search,
          mode: "insensitive",
        },
      },

      {
        registrationNumber: {
          contains: search,
          mode: "insensitive",
        },
      },

      {
        partner: {
          is: {
            fullName: {
              contains: search,
              mode: "insensitive",
            },
          },
        },
      },

      {
        partner: {
          is: {
            email: {
              contains: search,
              mode: "insensitive",
            },
          },
        },
      },

      {
        partner: {
          is: {
            phoneNumber: {
              contains: search,
            },
          },
        },
      },
    ];
  }

  return where;
};

// ==========================================
// ORGANIZER SORTING
// ==========================================

const getOrganizerOrderBy = (
  sortBy: GetAllOrganizersQuery["sortBy"],
): Prisma.BusinessDetailsOrderByWithRelationInput[] => {
  switch (sortBy) {
    case "oldest":
      return [
        { createdAt: "asc" },
        { id: "asc" },
      ];

    case "recently_updated":
      return [
        { updatedAt: "desc" },
        { id: "desc" },
      ];

    case "brand_name":
      return [
        {
          brandName: {
            sort: "asc",
            nulls: "last",
          },
        },
        { id: "asc" },
      ];

    case "newest":
    default:
      return [
        { createdAt: "desc" },
        { id: "desc" },
      ];
  }
};

// ==========================================
// API 1 - GET ALL ORGANIZERS
// ==========================================



// ==========================================
// GET ALL ORGANIZERS
// ==========================================

export const getAllOrganizersService = async (
  query: GetAllOrganizersQuery,
) => {
  const { page, limit, sortBy } = query;

  const skip = (page - 1) * limit;

  const now = new Date();

  const where = buildOrganizerWhere(query);

  const orderBy = getOrganizerOrderBy(sortBy);

  // ======================================
  // BUSINESS STATUS SUMMARY FILTER
  //
  // Ignore selected business status.
  // Retain account status and other filters.
  // ======================================

  const businessSummaryWhere =
    buildOrganizerWhere({
      ...query,
      status: undefined,
    });

  // ======================================
  // ACCOUNT STATUS SUMMARY FILTER
  //
  // Ignore selected account status.
  // Retain business status and other filters.
  // ======================================

  const accountSummaryWhere =
    buildOrganizerWhere({
      ...query,
      accountStatus: undefined,
    });

  // ======================================
  // OVERALL SUMMARY FILTER
  //
  // Ignore both status filters.
  // Retain all other filters.
  // ======================================

  const overallSummaryWhere =
    buildOrganizerWhere({
      ...query,
      status: undefined,
      accountStatus: undefined,
    });

  // ======================================
  // FETCH ORGANIZERS AND STATUS COUNTS
  // ======================================

  const [
    organizers,
    total,
    totalOrganizers,
    businessStatusCounts,
    activeAccountCount,
    suspendedAccountCount,
    deletedAccountCount,
  ] = await prisma.$transaction(
    [
      // 1. Organizer list

      prisma.businessDetails.findMany({
        where,

        select: organizerListSelect,

        orderBy,

        skip,

        take: limit,
      }),

      // 2. Filtered pagination count

      prisma.businessDetails.count({
        where,
      }),

      // 3. Overall organizer count

      prisma.businessDetails.count({
        where: overallSummaryWhere,
      }),

      // 4. Business status counts

      prisma.businessDetails.groupBy({
        by: ["status"],

        where: businessSummaryWhere,

        orderBy: {
          status: "asc",
        },

        _count: {
          _all: true,
        },
      }),

      // 5. Active partner accounts

      prisma.businessDetails.count({
        where: {
          AND: [
            accountSummaryWhere,
            {
              partner: {
                is: {
                  accountStatus: PartnerStatus.ACTIVE,
                },
              },
            },
          ],
        },
      }),

      // 6. Suspended partner accounts

      prisma.businessDetails.count({
        where: {
          AND: [
            accountSummaryWhere,
            {
              partner: {
                is: {
                  accountStatus:
                    PartnerStatus.SUSPENDED,
                },
              },
            },
          ],
        },
      }),

      // 7. Deleted partner accounts

      prisma.businessDetails.count({
        where: {
          AND: [
            accountSummaryWhere,
            {
              partner: {
                is: {
                  accountStatus: PartnerStatus.DELETED,
                },
              },
            },
          ],
        },
      }),
    ],

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );

  // ======================================
  // PREPARE BUSINESS STATUS SUMMARY
  // ======================================

  const businessStatusSummary =
    Object.fromEntries(
      Object.values(BusinessStatus).map(
        (status) => [status, 0],
      ),
    ) as Record<BusinessStatus, number>;

  businessStatusCounts.forEach((item) => {
    businessStatusSummary[item.status] =
      typeof item._count === "object"
        ? (item._count._all ?? 0)
        : 0;
  });

  // ======================================
  // PREPARE ACCOUNT STATUS SUMMARY
  // ======================================

  const accountStatusSummary: Record<
    PartnerStatus,
    number
  > = {
    ACTIVE: activeAccountCount,

    SUSPENDED: suspendedAccountCount,

    DELETED: deletedAccountCount,
  };

  // ======================================
  // PREPARE RESPONSE SUMMARY
  // ======================================

  const summary = {
    totalOrganizers,

    // Existing business status fields
    // Retained for frontend compatibility.

    ...businessStatusSummary,

    // Separate status summaries

    businessStatus: businessStatusSummary,

    accountStatus: accountStatusSummary,
  };

  // ======================================
  // PREPARE RESPONSE FILTERS
  // ======================================

  const filters = {
    search: query.search ?? null,

    status: query.status ?? null,

    accountStatus: query.accountStatus ?? null,

    constitution: query.constitution ?? null,

    onboardingStep: query.onboardingStep ?? null,

    onboardingCompleted:
      query.onboardingCompleted ?? null,

    gstVerificationStatus:
      query.gstVerificationStatus ?? null,

    panVerificationStatus:
      query.panVerificationStatus ?? null,

    mcaVerificationStatus:
      query.mcaVerificationStatus ?? null,

    authorizationStatus:
      query.authorizationStatus ?? null,

    state: query.state ?? null,

    sortBy,
  };

  // ======================================
  // PREPARE PAGINATION
  // ======================================

  const pagination = {
    page,

    limit,

    total,

    totalPages: Math.ceil(total / limit),

    hasNextPage: page * limit < total,

    hasPreviousPage: page > 1,
  };

  // ======================================
  // EMPTY ORGANIZER LIST
  // ======================================

  if (organizers.length === 0) {
    return {
      summary,

      filters,

      items: [],

      pagination,
    };
  }

  // ======================================
  // FETCH ORGANIZER EVENT STATISTICS
  // ======================================

  const businessIds = organizers.map(
    (business) => business.id,
  );

  const [
    totalEventCounts,
    upcomingEventCounts,
    revenueByEvent,
    businessReviewStats,
    organizerEvents,
    refundsByEvent,
  ] = await prisma.$transaction(
    [
      // ==================================
      // 1. TOTAL EVENTS
      // ==================================

      prisma.event.groupBy({
        by: ["businessDetailsId"],

        where: {
          businessDetailsId: {
            in: businessIds,
          },

          isDeleted: false,

          deletedAt: null,
        },

        orderBy: {
          businessDetailsId: "asc",
        },

        _count: {
          _all: true,
        },
      }),

      // ==================================
      // 2. UPCOMING EVENTS
      // ==================================

      prisma.event.groupBy({
        by: ["businessDetailsId"],

        where: {
          businessDetailsId: {
            in: businessIds,
          },

          isDeleted: false,

          deletedAt: null,

          status: "PUBLISHED",

          dates: {
            some: {
              status: "SCHEDULED",

              startDateTime: {
                gt: now,
              },

              OR: [
                // Normal event date

                {
                  reactivationId: null,
                },

                // Published reactivation date

                {
                  reactivation: {
                    is: {
                      status: "PUBLISHED",
                    },
                  },
                },
              ],
            },
          },
        },

        orderBy: {
          businessDetailsId: "asc",
        },

        _count: {
          _all: true,
        },
      }),

      // ==================================
      // 3. TOTAL PAID REVENUE
      // ==================================

      prisma.eventBooking.groupBy({
        by: ["eventId"],

        where: {
          event: {
            is: {
              businessDetailsId: {
                in: businessIds,
              },
            },
          },

          paidAmount: {
            gt: 0,
          },
        },

        orderBy: {
          eventId: "asc",
        },

        _sum: {
          paidAmount: true,
        },
      }),

      // ==================================
      // 4. BUSINESS RATINGS AND REVIEWS
      // ==================================

      prisma.businessReview.groupBy({
        by: ["businessId"],

        where: {
          businessId: {
            in: businessIds,
          },

          status: "PUBLISHED",

          isDeleted: false,

          deletedAt: null,
        },

        orderBy: {
          businessId: "asc",
        },

        _avg: {
          rating: true,
        },

        _count: {
          _all: true,
        },
      }),

      // ==================================
      // 5. EVENT BUSINESS MAPPING
      // ==================================

      prisma.event.findMany({
        where: {
          businessDetailsId: {
            in: businessIds,
          },
        },

        select: {
          id: true,

          businessDetailsId: true,
        },
      }),

      // ==================================
      // 6. PROCESSED REFUNDS
      // ==================================

      prisma.eventBooking.groupBy({
        by: ["eventId"],

        where: {
          event: {
            is: {
              businessDetailsId: {
                in: businessIds,
              },
            },
          },

          paidAmount: {
            gt: 0,
          },

          refundStatus: {
            in: [
              "REFUNDED",
              "PARTIALLY_REFUNDED",
            ],
          },
        },

        orderBy: {
          eventId: "asc",
        },

        _sum: {
          refundAmount: true,
        },
      }),
    ],

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );

  // ======================================
  // PREPARE TOTAL EVENTS MAP
  // ======================================

  const totalEventsMap = new Map(
    totalEventCounts.map((item) => [
      item.businessDetailsId,

      typeof item._count === "object"
        ? (item._count._all ?? 0)
        : 0,
    ]),
  );

  // ======================================
  // PREPARE UPCOMING EVENTS MAP
  // ======================================

  const upcomingEventsMap = new Map(
    upcomingEventCounts.map((item) => [
      item.businessDetailsId,

      typeof item._count === "object"
        ? (item._count._all ?? 0)
        : 0,
    ]),
  );

  // ======================================
  // PREPARE BUSINESS REVIEWS MAP
  // ======================================

  const businessReviewMap = new Map(
    businessReviewStats.map((item) => [
      item.businessId,

      {
        averageRating: Number(
          (item._avg?.rating ?? 0).toFixed(1),
        ),

        totalReviews:
          typeof item._count === "object"
            ? (item._count._all ?? 0)
            : 0,
      },
    ]),
  );

  // ======================================
  // PREPARE EVENT BUSINESS MAP
  // ======================================

  const eventBusinessMap = new Map(
    organizerEvents.map((event) => [
      event.id,

      event.businessDetailsId,
    ]),
  );

  // ======================================
  // PREPARE REFUND MAP
  // ======================================

  const refundMap = new Map(
    refundsByEvent.map((item) => [
      item.eventId,

      item._sum?.refundAmount ??
        new Prisma.Decimal(0),
    ]),
  );

  // ======================================
  // CALCULATE NET REVENUE PER ORGANIZER
  // ======================================

  const revenueMap = new Map<
    string,
    Prisma.Decimal
  >();

  for (const item of revenueByEvent) {
    const businessId = eventBusinessMap.get(
      item.eventId,
    );

    if (!businessId) {
      continue;
    }

    const paidAmount =
      item._sum?.paidAmount ??
      new Prisma.Decimal(0);

    const refundAmount =
      refundMap.get(item.eventId) ??
      new Prisma.Decimal(0);

    const netRevenue = paidAmount.minus(
      refundAmount,
    );

    const existingRevenue =
      revenueMap.get(businessId) ??
      new Prisma.Decimal(0);

    revenueMap.set(
      businessId,

      existingRevenue.plus(netRevenue),
    );
  }

  // ======================================
  // FORMAT ORGANIZER LIST
  // ======================================

  const items = organizers.map((business) => ({
    businessId: business.id,

    partnerId: business.partnerId,

    legalName: business.legalName,

    tradeName: business.tradeName,

    brandName: business.brandName,

    logoUrl: business.logoUrl,

    constitution: business.constitution,

    // ==================================
    // BUSINESS STATUS
    // ==================================

    status: business.status,

    // ==================================
    // EVENT PARTNER ACCOUNT STATUS
    // ==================================

    accountStatus: business.partner.accountStatus,

    // ==================================
    // LOCATION
    // ==================================

    principalPlace: business.principalPlace,

    state: business.state,

    registeredSince: business.registeredSince,

    // ==================================
    // ONBOARDING
    // ==================================

    onboardingStep: business.onboardingStep,

    onboardingCompleted:
      business.onboardingCompleted,

    // ==================================
    // VERIFICATION STATUS
    // ==================================

    gstVerificationStatus:
      business.gstVerificationStatus,

    panVerificationStatus:
      business.panVerificationStatus,

    mcaVerificationStatus:
      business.mcaVerificationStatus,

    authorizationStatus:
      business.authorizationStatus,

    // ==================================
    // EVENT PARTNER INFORMATION
    // ==================================

    partner: {
      id: business.partner.id,

      fullName: business.partner.fullName,

      email: business.partner.email,

      phoneNumber: business.partner.phoneNumber,

      profilePhoto: business.partner.profilePhoto,

      accountStatus:
        business.partner.accountStatus,

      deletedAt: business.partner.deletedAt,

      lastLoginAt: business.partner.lastLoginAt,

      lastActiveAt: business.partner.lastActiveAt,
    },

    // ==================================
    // EVENT STATISTICS
    // ==================================

    totalEvents:
      totalEventsMap.get(business.id) ?? 0,

    upcomingEvents:
      upcomingEventsMap.get(business.id) ?? 0,

    // ==================================
    // REVENUE
    // ==================================

    totalRevenue: Number(
      (
        revenueMap.get(business.id) ??
        new Prisma.Decimal(0)
      ).toFixed(2),
    ),

    // ==================================
    // RATINGS AND REVIEWS
    // ==================================

    averageRating:
      businessReviewMap.get(business.id)
        ?.averageRating ?? 0,

    totalReviews:
      businessReviewMap.get(business.id)
        ?.totalReviews ?? 0,

    // ==================================
    // TIMESTAMPS
    // ==================================

    createdAt: business.createdAt,

    updatedAt: business.updatedAt,
  }));

  // ======================================
  // RETURN RESPONSE
  // ======================================

  return {
    summary,

    filters,

    items,

    pagination,
  };
};

// ==========================================
// API 2 - GET ORGANIZER DETAILS
// ==========================================

export const getOrganizerDetailsService =
  async (businessId: string) => {
    return prisma.$transaction(
      async (tx) => {
        // ==================================
        // FETCH BUSINESS AND ORGANIZER
        // ==================================

        const business =
          await tx.businessDetails.findUnique({
            where: {
              id: businessId,
            },

            select: organizerDetailsSelect,
          });

        if (!business) {
          throw new OrganizerServiceError(
            "Organizer business not found",
            404,
          );
        }

        // ==================================
        // FETCH ADDITIONAL STATISTICS
        // ==================================

        const [
          eventStatusCounts,
          documentDetails,
          yourEvents,
          verifyId,
        ] = await Promise.all([
          // Event status counts

          tx.event.groupBy({
            by: ["status"],

            where: {
              businessDetailsId: businessId,

              isDeleted: false,

              deletedAt: null,
            },

            orderBy: {
              status: "asc",
            },

            _count: {
              _all: true,
            },
          }),

          // Document availability
          // Do not return raw storage keys

          tx.businessDetails.findUniqueOrThrow({
            where: {
              id: businessId,
            },

            select: {
              partnershipDeedKey: true,

              authorizationDocumentKey: true,

              directorsOrPartners: true,
            },
          }),

          // Organizer event preferences

          tx.businessDetails.findUniqueOrThrow({
            where: {
              id: businessId,
            },

            select: {
              yourEvents: {
                select: {
                  id: true,
                },
              },
            },
          }),

          // Identity verification availability

          tx.businessDetails.findUniqueOrThrow({
            where: {
              id: businessId,
            },

            select: {
              verifyId: {
                select: {
                  id: true,
                },
              },
            },
          }),
        ]);

        // ==================================
        // EVENT STATISTICS
        // ==================================

        const eventStatusMap = new Map(
  eventStatusCounts.map((item) => [
    item.status,
    typeof item._count === "object"
      ? (item._count._all ?? 0)
      : 0,
  ]),
);

        // ==================================
        // FORMAT FINAL RESPONSE
        // ==================================

        return {
          businessId: business.id,

          partnerId: business.partnerId,

          // ================================
          // 1. PERSONAL DETAILS
          // ================================

          personalDetails: {
            id: business.partner.id,

            fullName:
              business.partner.fullName,

            profilePhoto:
              business.partner.profilePhoto,

            phoneNumber:
              business.partner.phoneNumber,

            isPhoneVerified:
              business.partner.isPhoneVerified,

            phoneVerifiedAt:
              business.partner.phoneVerifiedAt,

            email:
              business.partner.email,

            isEmailVerified:
              business.partner.isEmailVerified,

            emailVerifiedAt:
              business.partner.emailVerifiedAt,

            gender:
              business.partner.gender,

            languages:
              business.partner.languages,

            whatsappUpdates:
              business.partner.whatsappUpdates,

            accountStatus:
              business.partner.accountStatus,

            lastLoginAt:
              business.partner.lastLoginAt,

            lastActiveAt:
              business.partner.lastActiveAt,

            deletedAt:
              business.partner.deletedAt,

            createdAt:
              business.partner.createdAt,

            updatedAt:
              business.partner.updatedAt,
          },

          // ================================
          // 2. BUSINESS DETAILS
          // ================================

          businessDetails: {
            legalName: business.legalName,

            tradeName: business.tradeName,

            brandName: business.brandName,

            constitution:
              business.constitution,

            registeredSince:
              business.registeredSince,

            principalPlace:
              business.principalPlace,

            state: business.state,

            registeredPincode:
              business.registeredPincode,

            businessConfirmedAt:
              business.businessConfirmedAt,
          },

          // ================================
          // 3. GST DETAILS
          // ================================

          gstDetails: {
            hasGst: business.hasGst,

            gstNumber: business.gstNumber,

            gstStatus: business.gstStatus,

            verificationStatus:
              business.gstVerificationStatus,

            isVerified:
              business.gstVerificationStatus ===
              "VERIFIED",

            verifiedAt:
              business.gstVerifiedAt,
          },

          // ================================
          // 4. PAN DETAILS
          // ================================

          panDetails: {
            panLastFour:
              business.panLastFour,

            maskedPanNumber:
              business.panLastFour
                ? `******${business.panLastFour}`
                : null,

            panName: business.panName,

            panStatus: business.panStatus,

            panCategory:
              business.panCategory,

            verificationStatus:
              business.panVerificationStatus,

            isVerified:
              business.panVerificationStatus ===
              "VERIFIED",

            verifiedAt:
              business.panVerifiedAt,

            isAadhaarLinked:
              business.isAadhaarLinked,
          },

          // ================================
          // 5. MCA DETAILS
          // ================================

          mcaDetails: {
            registrationType:
              business.registrationType,

            registrationNumber:
              business.registrationNumber,

            incorporationDate:
              business.incorporationDate,

            companyStatus:
              business.companyStatus,

            verificationStatus:
              business.mcaVerificationStatus,

            isVerified:
              business.mcaVerificationStatus ===
              "VERIFIED",

            verifiedAt:
              business.mcaVerifiedAt,

            isMcaNameMatched:
              business.isMcaNameMatched,

            hasDirectorsOrPartners:
              documentDetails.directorsOrPartners !==
              null,
          },

          // ================================
          // 6. REPRESENTATIVE DETAILS
          // ================================

          representativeDetails: {
            representativeName:
              business.representativeName,

            designation:
              business.designation,

            authorizationStatus:
              business.authorizationStatus,

            isAuthorized:
              business.authorizationStatus ===
              "VERIFIED",
          },

          // ================================
          // 7. DOCUMENT SUMMARY
          // ================================

          documents: {
            hasPartnershipDeed:
              !!documentDetails.partnershipDeedKey,

            hasAuthorizationDocument:
              !!documentDetails.authorizationDocumentKey,

            hasIdentityVerification:
              !!verifyId.verifyId,

            identityVerificationId:
              verifyId.verifyId?.id ?? null,
          },

          // ================================
          // 8. BRAND PROFILE
          // ================================

          brandProfile: {
            brandName: business.brandName,

            logoUrl: business.logoUrl,

            coverPhotoUrl:
              business.coverPhotoUrl,

            tagline: business.tagline,

            description: business.description,

            instagramUrl:
              business.instagramUrl,

            website: business.website,

            hostingSince:
              business.hostingSince,
          },

          // ================================
          // 9. VERIFICATION SUMMARY
          // ================================

          verificationSummary: {
            isPhoneVerified:
              business.partner.isPhoneVerified,

            isEmailVerified:
              business.partner.isEmailVerified,

            ...getVerificationSummary(
              business,
            ),
          },

          // ================================
          // 10. ONBOARDING DETAILS
          // ================================

          onboarding: {
            currentStep:
              business.onboardingStep,

            isCompleted:
              business.onboardingCompleted,

            status: business.status,

            submittedAt:
              business.submittedAt,

            approvedAt:
              business.approvedAt,

            activatedAt:
              business.activatedAt,

            rejectedAt:
              business.rejectedAt,

            rejectionReason:
              business.rejectionReason,
          },

          // ================================
          // 11. EVENT STATISTICS
          // ================================

          eventStatistics: {
            totalEvents:
              business._count.events,

            draftEvents:
              eventStatusMap.get("DRAFT") ?? 0,

            submittedEvents:
              eventStatusMap.get("SUBMITTED") ?? 0,

            underReviewEvents:
              eventStatusMap.get("UNDER_REVIEW") ?? 0,

            approvedEvents:
              eventStatusMap.get("APPROVED") ?? 0,

            publishedEvents:
              eventStatusMap.get("PUBLISHED") ?? 0,

            rejectedEvents:
              eventStatusMap.get("REJECTED") ?? 0,

            pausedEvents:
              eventStatusMap.get("PAUSED") ?? 0,

            expiredEvents:
              eventStatusMap.get("EXPIRED") ?? 0,

            completedEvents:
              eventStatusMap.get("COMPLETED") ?? 0,

            cancelledEvents:
              eventStatusMap.get("CANCELLED") ?? 0,
          },

          // ================================
          // 12. RECENT EVENTS
          // ================================

          recentEvents: business.events.map(
            (event) => ({
              eventId: event.id,

              title: event.title,

              eventDurationType:
                event.eventDurationType,

              tripType: event.tripType,

              status: event.status,

              visibility: event.visibility,

              coverPhoto:
                event.photos[0]?.photoUrl ?? null,

              totalCapacity:
                event.totalCapacity,

              averageRating:
                Number(event.averageRating ?? 0),

              totalReviews:
                event.totalReviews,

              totalLikes:
                event._count.likes,

              totalBookings:
                event._count.bookings,

              publishedAt:
                event.publishedAt,

              createdAt:
                event.createdAt,
            }),
          ),

          // ================================
          // 13. HOST DETAILS
          // ================================

          hostDetails: {
            totalHosts:
              business._count.hosts,

            hosts: business.hosts.map(
              (host) => ({
                hostId: host.id,

                fullName: host.fullName,

                phoneNumber:
                  host.phoneNumber,

                email: host.email,

                gender: host.gender,

                languages: host.languages,

                profilePhoto:
                  host.partner?.profilePhoto ??
                  null,

                accountStatus:
                  host.partner?.accountStatus ??
                  null,

                totalAssignedEvents:
                  host._count.assignedEvents,

                totalPrimaryHostedEvents:
                  host._count.primaryHostedEvents,
              }),
            ),
          },

          // ================================
          // 14. BANK DETAILS SUMMARY
          // ================================

          bankDetails: {
            hasBankAccount:
              business._count.bankDetails > 0,

            totalBankAccounts:
              business._count.bankDetails,
          },

          // ================================
          // 15. AGREEMENTS AND CONSENTS
          // ================================

          agreements: {
            totalAgreements:
              business._count.agreements,

            hasAgreements:
              business._count.agreements > 0,

            totalConsents:
              business._count.consents,

            partnerSignedAgreements:
              business.partner._count
                .signedAgreements,

            partnerConsents:
              business.partner._count.consents,
          },

          // ================================
          // 16. VENUE SUMMARY
          // ================================

          venueDetails: {
            totalVenues:
              business._count.venues,
          },

          // ================================
          // 17. REVIEWS SUMMARY
          // ================================

          reviewDetails: {
            totalPartnerReviews:
              business._count.reviews,

            totalBusinessReviews:
              business._count.businessReviews,
          },

          // ================================
          // 18. EVENT PREFERENCES
          // ================================

          eventPreferences: {
            isConfigured:
              !!yourEvents.yourEvents,

            configurationId:
              yourEvents.yourEvents?.id ?? null,
          },

          // ================================
          // 19. ACCOUNT SUMMARY
          // ================================

          accountSummary: {
            totalBusinesses:
              business.partner._count.businesses,

            totalPartnerHostProfiles:
              business.partner._count.hosts,

            accountStatus:
              business.partner.accountStatus,

            businessStatus:
              business.status,
          },

          // ================================
          // 20. TIMESTAMPS
          // ================================

          status: business.status,

          createdAt: business.createdAt,

          updatedAt: business.updatedAt,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.RepeatableRead,

        maxWait: 5000,

        timeout: 15000,
      },
    );
  };