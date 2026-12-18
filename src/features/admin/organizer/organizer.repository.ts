import { Prisma } from "@prisma/client";

import {
  GetAllOrganizersQuery,
  OrganizerSortBy,
} from "./organizer.types";

// ==========================================
// ORGANIZER LIST SELECT
// ==========================================



// ==========================================
// ORGANIZER LIST SELECT
// ==========================================

// ==========================================
// ORGANIZER LIST SELECT
// ==========================================

// ==========================================
// ORGANIZER LIST SELECT
// ==========================================

export const organizerListSelect = {
  id: true,
  partnerId: true,

  // Business information

  legalName: true,
  tradeName: true,
  brandName: true,
  logoUrl: true,
  constitution: true,

  // Business status

  status: true,

  // Business location

  principalPlace: true,
  state: true,
  registeredSince: true,

  // Onboarding

  onboardingStep: true,
  onboardingCompleted: true,

  // Verification status

  gstVerificationStatus: true,
  panVerificationStatus: true,
  mcaVerificationStatus: true,
  authorizationStatus: true,

  // Event partner information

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

  // Timestamps

  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BusinessDetailsSelect;

// ==========================================
// BUILD ORGANIZER FILTERS
// ==========================================

export const buildOrganizerWhere = (
  query: GetAllOrganizersQuery,
): Prisma.BusinessDetailsWhereInput => {
  const where: Prisma.BusinessDetailsWhereInput = {};

  // ======================================
  // BUSINESS STATUS
  // ======================================

  if (query.status) {
    where.status = query.status;
  }

  // ======================================
  // EVENT PARTNER ACCOUNT STATUS
  // ======================================

  if (query.accountStatus) {
    where.partner = {
      is: {
        accountStatus: query.accountStatus,
      },
    };
  }

  // ======================================
  // BUSINESS CONSTITUTION
  // ======================================

  if (query.constitution) {
    where.constitution = query.constitution;
  }

  // ======================================
  // ONBOARDING FILTERS
  // ======================================

  if (query.onboardingStep) {
    where.onboardingStep = query.onboardingStep;
  }

  if (query.onboardingCompleted !== undefined) {
    where.onboardingCompleted =
      query.onboardingCompleted;
  }

  // ======================================
  // VERIFICATION FILTERS
  // ======================================

  if (query.gstVerificationStatus) {
    where.gstVerificationStatus =
      query.gstVerificationStatus;
  }

  if (query.panVerificationStatus) {
    where.panVerificationStatus =
      query.panVerificationStatus;
  }

  if (query.mcaVerificationStatus) {
    where.mcaVerificationStatus =
      query.mcaVerificationStatus;
  }

  if (query.authorizationStatus) {
    where.authorizationStatus =
      query.authorizationStatus;
  }

  // ======================================
  // LOCATION FILTERS
  // ======================================

  if (query.state) {
    where.state = {
      equals: query.state,
      mode: "insensitive",
    };
  }

  // ======================================
  // SEARCH FILTER
  // ======================================

  if (query.search) {
    const search = query.search.trim();

    where.OR = [
      {
        legalName: {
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
        tradeName: {
          contains: search,
          mode: "insensitive",
        },
      },

      {
        principalPlace: {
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

export const getOrganizerOrderBy = (
  sortBy: OrganizerSortBy,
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
        { id: "asc" },
      ];

    case "brand_name":
      return [
        { brandName: "asc" },
        { legalName: "asc" },
        { id: "asc" },
      ];

    case "newest":
    default:
      return [
        { createdAt: "desc" },
        { id: "asc" },
      ];
  }
};