
import { VerificationStatus, VerificationType } from "@prisma/client";
import connectPostgres from "../../../../config/db";
import { prisma } from "../../../../prisma/prismaClient";
import { formatLastSeen } from "../../../../utils/lastSeen";
import { getReplyTimeLabel, MIN_REPLY_SAMPLES } from "../../../chat/user-reply-stats.service";
import { getUsersPresence } from "../../../lastActivity/lastActivity.service";
import { User, UserOverviewAnswer, VerificationDisplayStatus, VerificationFlowItem } from "./users.types";

// ==========================================
// SUPPORTED VERIFICATION CONFIGURATION
// ==========================================

const USER_VERIFICATION_CONFIG = [
  {
    type: VerificationType.GOVERNMENT_ID,
    title: "Government ID",
    description: "Government identity verification",
    maxPoints: 40,
  },
  {
    type: VerificationType.FACE_VERIFICATION,
    title: "Face verification",
    description: "Face identity verification",
    maxPoints: 30,
  },
  {
    type: VerificationType.VIDEO_VERIFICATION,
    title: "Video verification",
    description: "Video identity verification",
    maxPoints: 30,
  },
] as const;

const SUPPORTED_VERIFICATION_TYPES =
  USER_VERIFICATION_CONFIG.map(
    (item) => item.type
  );

// ==========================================
// MASK PHONE NUMBER
// ==========================================

const maskVerificationPhone = (
  phoneNumber: string | null
): string | null => {
  if (!phoneNumber) {
    return null;
  }

  if (phoneNumber.length <= 4) {
    return "****";
  }

  return (
    "*".repeat(phoneNumber.length - 4) +
    phoneNumber.slice(-4)
  );
};

// ==========================================
// MASK DOCUMENT NUMBER
// ==========================================

const maskVerificationDocument = (
  documentNumber: string | null
): string | null => {
  if (!documentNumber) {
    return null;
  }

  const cleaned = documentNumber.replace(
    /\s/g,
    ""
  );

  if (cleaned.length <= 4) {
    return "XXXX";
  }

  return (
    "X".repeat(cleaned.length - 4) +
    cleaned.slice(-4)
  );
};

// ==========================================
// GET EFFECTIVE VERIFICATION STATUS
// ==========================================

const getEffectiveVerificationStatus = (
  status: VerificationStatus,
  expiresAt: Date | null,
  now: Date
): VerificationDisplayStatus => {
  if (
    status === VerificationStatus.VERIFIED &&
    expiresAt &&
    expiresAt <= now
  ) {
    return "EXPIRED";
  }

  return status;
};


export const getAllUsers = async () => {
  const now = new Date();

  const users = await prisma.user.findMany({
    select: {
      id: true,
      full_name: true,
      birth_date: true,
      gender: true,
      height: true,
      trust_score: true,
      account_status: true,

      profile: {
        select: {
          city: true,
        },
      },

      userPackages: {
        where: {
          status: "ACTIVE",
          startDate: {
            lte: now,
          },
          OR: [
            { endDate: null },
            { endDate: { gt: now } },
          ],
        },
        select: {
          currentPackage: {
            select: {
              name: true,
            },
          },
          package: {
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

      wallet: {
        select: {
          balance: true,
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
    {
      is_primary: "desc",
    },
    {
      order: "asc",
    },
    {
      created_at: "asc",
    },
  ],
  take: 1,
},

    },

    orderBy: {
      created_at: "desc",
    },
  });

  return users.map((user) => {
    let age: number | null = null;

    if (user.birth_date) {
      const today = new Date();
      const birthDate = new Date(user.birth_date);

      age =
        today.getUTCFullYear() -
        birthDate.getUTCFullYear();

      const monthDifference =
        today.getUTCMonth() -
        birthDate.getUTCMonth();

      if (
        monthDifference < 0 ||
        (monthDifference === 0 &&
          today.getUTCDate() < birthDate.getUTCDate())
      ) {
        age--;
      }
    }

    const activePackage = user.userPackages[0];

    const packageName =
      activePackage?.currentPackage?.name ??
      activePackage?.package?.name ??
      "FREE";

    return {
      id: user.id,
      userName: user.full_name,
      profilePhoto: user.photos[0]?.media_url ?? null,
      city: user.profile?.city ?? null,
      gender: user.gender,
      height: user.height,
      age,
      package: packageName,
      trustScore: user.trust_score,
      walletBalance: Number(user.wallet?.balance ?? 0),
      status: user.account_status,
    };
  });
};








// Keep your existing imports for:
// getUsersPresence
// formatLastSeen
// getReplyTimeLabel
// MIN_REPLY_SAMPLES

// ==========================================
// HELPER: FORMAT BIRTH DATE
// ==========================================

const formatBirthDate = (
  date: Date | string | null
): string | null => {
  if (!date) return null;

  const d = new Date(date);

  if (Number.isNaN(d.getTime())) return null;

  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();

  return `${day}-${month}-${year}`;
};



const getUserAge = (
  birthDate: Date | null
): number | null => {
  if (!birthDate) return null;

  const today = new Date();
  const dob = new Date(birthDate);

  if (Number.isNaN(dob.getTime())) return null;

  let age =
    today.getUTCFullYear() - dob.getUTCFullYear();

  const monthDiff =
    today.getUTCMonth() - dob.getUTCMonth();

  if (
    monthDiff < 0 ||
    (monthDiff === 0 &&
      today.getUTCDate() < dob.getUTCDate())
  ) {
    age--;
  }

  return age >= 0 ? age : null;
};


// ==========================================
// GET SINGLE USER - VERIFICATION DETAILS
// ==========================================

export const getAdminUserVerification = async (
  userId: string
) => {
  const now = new Date();

  // ==========================================
  // STEP 1 - FETCH USER VERIFICATION DATA
  // ==========================================

  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      id: true,
      full_name: true,
      phone_number: true,
      is_phone_verified: true,
      trust_score: true,
      badge_count: true,
      account_status: true,
      created_at: true,

      // ======================================
      // SUPPORTED VERIFICATIONS ONLY
      // ======================================

      verifications: {
        where: {
          type: {
            in: SUPPORTED_VERIFICATION_TYPES,
          },
        },

        select: {
          id: true,
          type: true,
          status: true,
          points: true,
          maxPoints: true,
          governmentIdType: true,
          verifiedName: true,
          governmentIdPhotoKey: true,

          provider: true,
          providerRef: true,

          startedAt: true,
          verifiedAt: true,
          expiresAt: true,

          rejectionReason: true,

          createdAt: true,
          updatedAt: true,
        },
      },

      // ======================================
      // MANUAL GOVERNMENT ID VERIFICATION
      // ======================================

      manualGovernmentIdVerification: {
        select: {
          id: true,
          verificationId: true,

          documentType: true,
          documentNumber: true,

          fullName: true,
          dateOfBirth: true,

          frontPhoto: true,
          backPhoto: true,

          status: true,

          reviewedBy: true,
          reviewedAt: true,
          verifiedAt: true,

          rejectionReason: true,

          createdAt: true,
          updatedAt: true,
        },
      },

      // ======================================
      // GOVERNMENT ID ATTEMPT HISTORY
      // ======================================

      governmentIdAttempts: {
        select: {
          id: true,
          verificationId: true,

          documentType: true,
          status: true,

          transactionId: true,
          referenceId: true,
          providerRequestId: true,

          consentGivenAt: true,
          authorizedAt: true,
          completedAt: true,
          expiresAt: true,

          failureReason: true,

          createdAt: true,
          updatedAt: true,
        },

        orderBy: {
          createdAt: "desc",
        },

        take: 20,
      },

      _count: {
        select: {
          governmentIdAttempts: true,
        },
      },
    },
  });

  if (!user) {
    throw new Error("User not found");
  }

  // ==========================================
  // STEP 2 - FIND INDIVIDUAL VERIFICATIONS
  // ==========================================

  const governmentIdVerification =
    user.verifications.find(
      (item) =>
        item.type ===
        VerificationType.GOVERNMENT_ID
    ) ?? null;

  const faceVerificationRecord =
    user.verifications.find(
      (item) =>
        item.type ===
        VerificationType.FACE_VERIFICATION
    ) ?? null;

  const videoVerificationRecord =
    user.verifications.find(
      (item) =>
        item.type ===
        VerificationType.VIDEO_VERIFICATION
    ) ?? null;

  const manualGovernmentId =
    user.manualGovernmentIdVerification;

  // ==========================================
  // STEP 3 - PHONE VERIFICATION
  // ==========================================

  const phoneVerification = {
    type: "PHONE_VERIFICATION" as const,

    title: "Phone verification",

    description: "OTP verification",

    phoneNumber: maskVerificationPhone(
      user.phone_number
    ),

    status: user.is_phone_verified
      ? ("VERIFIED" as const)
      : ("NOT_STARTED" as const),

    isVerified: user.is_phone_verified,

    method: "OTP",

    points: 0,
    maxPoints: 0,

    // No dedicated phone verification
    // timestamp exists in current schema

    verifiedAt: null,
    expiresAt: null,

    memberSince: user.created_at,
  };

  // ==========================================
  // STEP 4 - FORMAT VERIFICATION DETAILS
  // ==========================================

  const formatVerification = (
    config: (typeof USER_VERIFICATION_CONFIG)[number],

    record:
      | (typeof user.verifications)[number]
      | null
  ) => {
    const status: VerificationDisplayStatus =
      record
        ? getEffectiveVerificationStatus(
            record.status,
            record.expiresAt,
            now
          )
        : "NOT_STARTED";

    const isVerified =
      status === "VERIFIED";

    return {
      id: record?.id ?? null,

      type: config.type,
      title: config.title,
      description: config.description,

      status,

      // Original database status

      storedStatus:
        record?.status ?? "NOT_STARTED",

      isVerified,

      // Count points only when verification
      // is currently valid

      points: isVerified
        ? record?.points ?? 0
        : 0,

      storedPoints: record?.points ?? 0,

      maxPoints:
        record?.maxPoints ??
        config.maxPoints,

      provider: record?.provider ?? null,

      startedAt: record?.startedAt ?? null,

      verifiedAt:
        record?.verifiedAt ?? null,

      expiresAt:
        record?.expiresAt ?? null,

      rejectionReason:
        record?.rejectionReason ?? null,

      createdAt:
        record?.createdAt ?? null,

      updatedAt:
        record?.updatedAt ?? null,
    };
  };

  const governmentId =
    formatVerification(
      USER_VERIFICATION_CONFIG[0],
      governmentIdVerification
    );

  const faceVerification =
    formatVerification(
      USER_VERIFICATION_CONFIG[1],
      faceVerificationRecord
    );

  const videoVerification =
    formatVerification(
      USER_VERIFICATION_CONFIG[2],
      videoVerificationRecord
    );

  // ==========================================
  // STEP 5 - VERIFICATION FLOW
  // ==========================================

  const verificationFlow: VerificationFlowItem[] =
    [
      {
        type: "PHONE_VERIFICATION",
        title: "Phone",
        description: "OTP verification",

        status: phoneVerification.status,

        points: 0,
        maxPoints: 0,

        verifiedAt: null,
        expiresAt: null,
      },

      {
        type: governmentId.type,
        title: "Government ID",
        description: "Identity verification",

        status: governmentId.status,

        points: governmentId.points,
        maxPoints: governmentId.maxPoints,

        verifiedAt: governmentId.verifiedAt,
        expiresAt: governmentId.expiresAt,
      },

      {
        type: faceVerification.type,
        title: "Face",
        description: "Face verification",

        status: faceVerification.status,

        points: faceVerification.points,
        maxPoints: faceVerification.maxPoints,

        verifiedAt: faceVerification.verifiedAt,
        expiresAt: faceVerification.expiresAt,
      },

      {
        type: videoVerification.type,
        title: "Video",
        description: "Video verification",

        status: videoVerification.status,

        points: videoVerification.points,
        maxPoints: videoVerification.maxPoints,

        verifiedAt: videoVerification.verifiedAt,
        expiresAt: videoVerification.expiresAt,
      },
    ];

  // ==========================================
  // STEP 6 - VERIFICATION SUMMARY
  // ==========================================

  const totalVerifications =
    verificationFlow.length;

  const completedCount =
    verificationFlow.filter(
      (item) => item.status === "VERIFIED"
    ).length;

  const inProgressCount =
    verificationFlow.filter(
      (item) => item.status === "IN_PROGRESS"
    ).length;

  const notStartedCount =
    verificationFlow.filter(
      (item) => item.status === "NOT_STARTED"
    ).length;

  const rejectedCount =
    verificationFlow.filter(
      (item) => item.status === "REJECTED"
    ).length;

  const expiredCount =
    verificationFlow.filter(
      (item) => item.status === "EXPIRED"
    ).length;

  const lockedCount =
    verificationFlow.filter(
      (item) => item.status === "LOCKED"
    ).length;

  const remainingCount =
    totalVerifications - completedCount;

  const earnedPoints =
    verificationFlow.reduce(
      (total, item) => total + item.points,
      0
    );

  const maxPoints =
    verificationFlow.reduce(
      (total, item) => total + item.maxPoints,
      0
    );

  const completionPercentage =
    totalVerifications > 0
      ? Math.round(
          (completedCount /
            totalVerifications) *
            100
        )
      : 0;

  const trustPercentage =
    maxPoints > 0
      ? Math.round(
          (earnedPoints / maxPoints) * 100
        )
      : 0;

  const isFullyVerified =
    completedCount === totalVerifications;

  // ==========================================
  // STEP 7 - MANUAL REVIEW
  // ==========================================

  // IN_PROGRESS manual submissions are treated
  // as awaiting review in this implementation.
  // Confirm this matches your submission service.

  const isManualReviewPending =
    manualGovernmentId !== null &&
    manualGovernmentId.status ===
      VerificationStatus.IN_PROGRESS;

  const manualVerificationDetails =
    manualGovernmentId
      ? {
          id: manualGovernmentId.id,

          verificationId:
            manualGovernmentId.verificationId,

          documentType:
            manualGovernmentId.documentType,

          documentNumber:
            maskVerificationDocument(
              manualGovernmentId.documentNumber
            ),

          fullName:
            manualGovernmentId.fullName,

          dateOfBirth:
            manualGovernmentId.dateOfBirth,

          hasFrontPhoto:
            Boolean(manualGovernmentId.frontPhoto),

          hasBackPhoto:
            Boolean(manualGovernmentId.backPhoto),

          status: manualGovernmentId.status,

          reviewedBy:
            manualGovernmentId.reviewedBy,

          reviewedAt:
            manualGovernmentId.reviewedAt,

          verifiedAt:
            manualGovernmentId.verifiedAt,

          rejectionReason:
            manualGovernmentId.rejectionReason,

          submittedAt:
            manualGovernmentId.createdAt,

          updatedAt:
            manualGovernmentId.updatedAt,
        }
      : null;

  const pendingReviewItems =
    isManualReviewPending &&
    manualVerificationDetails
      ? [
          {
            ...manualVerificationDetails,

            type: "GOVERNMENT_ID",

            title:
              "Government ID verification",

            description:
              "Manual identity verification",

            method: "MANUAL",

            displayStatus: "PENDING_REVIEW",

            reviewRequired: true,
          },
        ]
      : [];

  // ==========================================
  // STEP 8 - GOVERNMENT ID DETAILS
  // ==========================================

  const governmentIdDetails = {
    ...governmentId,

    documentType:
      governmentIdVerification
        ?.governmentIdType ??
      manualGovernmentId?.documentType ??
      null,

    verifiedName:
      governmentIdVerification
        ?.verifiedName ?? null,

    submittedName:
      manualGovernmentId?.fullName ?? null,

    documentNumber:
      maskVerificationDocument(
        manualGovernmentId?.documentNumber ??
          null
      ),

    providerRef:
      governmentIdVerification
        ?.providerRef ?? null,

    hasGovernmentIdPhoto: Boolean(
      governmentIdVerification
        ?.governmentIdPhotoKey
    ),

    hasManualSubmission:
      manualGovernmentId !== null,

    manualVerification:
      manualVerificationDetails,
  };

  // ==========================================
  // STEP 9 - ATTEMPT HISTORY
  // ==========================================

  const attemptItems =
    user.governmentIdAttempts.map(
      (attempt) => ({
        id: attempt.id,

        verificationId:
          attempt.verificationId,

        documentType:
          attempt.documentType,

        status: attempt.status,

        transactionId:
          attempt.transactionId,

        referenceId:
          attempt.referenceId,

        providerRequestId:
          attempt.providerRequestId,

        consentGivenAt:
          attempt.consentGivenAt,

        authorizedAt:
          attempt.authorizedAt,

        completedAt:
          attempt.completedAt,

        expiresAt:
          attempt.expiresAt,

        failureReason:
          attempt.failureReason,

        createdAt:
          attempt.createdAt,

        updatedAt:
          attempt.updatedAt,
      })
    );

  // ==========================================
  // STEP 10 - FINAL RESPONSE
  // ==========================================

  return {
    // Common user details

    id: user.id,
    fullName: user.full_name,
    accountStatus: user.account_status,

    // ========================================
    // SECTION 1 - VERIFICATION FLOW & TRUST
    // ========================================

    verificationSummary: {
      trustScore: user.trust_score,

      calculatedTrustScore: earnedPoints,

      trustPercentage,

      badgeCount: user.badge_count,

      earnedPoints,
      maxPoints,

      totalVerifications,
      completedCount,
      remainingCount,
      inProgressCount,
      notStartedCount,
      rejectedCount,
      expiredCount,
      lockedCount,

      completionPercentage,

      pendingReviewCount:
        pendingReviewItems.length,

      isFullyVerified,

      isPhoneVerified:
        user.is_phone_verified,

      isGovernmentIdVerified:
        governmentId.isVerified,

      isFaceVerified:
        faceVerification.isVerified,

      isVideoVerified:
        videoVerification.isVerified,
    },

    verificationFlow,

    // ========================================
    // SECTION 2 - PENDING YOUR REVIEW
    // ========================================

    pendingReviews: {
      totalPending:
        pendingReviewItems.length,

      hasPendingReview:
        pendingReviewItems.length > 0,

      items: pendingReviewItems,
    },

    // ========================================
    // SECTION 3 - VERIFICATION DETAILS
    // ========================================

    verificationDetails: [
      phoneVerification,
      governmentId,
      faceVerification,
      videoVerification,
    ],

    // ========================================
    // SECTION 4 - GOVERNMENT ID DETAILS
    // ========================================

    governmentIdDetails,

    // ========================================
    // SECTION 5 - FACE & VIDEO VERIFICATION
    // ========================================

    faceVerification,

    videoVerification,

    // ========================================
    // SECTION 6 - VERIFICATION ATTEMPTS
    // ========================================

    attemptHistory: {
      totalAttempts:
        user._count.governmentIdAttempts,

      returnedAttempts:
        attemptItems.length,

      hasMore:
        user._count.governmentIdAttempts >
        attemptItems.length,

      items: attemptItems,
    },

    // ========================================
    // SECTION 7 - VERIFICATION MANAGEMENT
    // ========================================

    verificationManagement: {
      trustScore: user.trust_score,

      calculatedTrustScore: earnedPoints,

      manualTrustScoreEditingEnabled: false,

      manualReviewRequired:
        isManualReviewPending,

      // Management eligibility only.
      // Actual actions require protected
      // mutation APIs and permission checks.

      items: [
        {
          type: "GOVERNMENT_ID",

          verificationId:
            governmentId.id,

          status:
            governmentId.status,

          eligibleForManualReview:
            isManualReviewPending,

          eligibleForReverification:
            governmentId.status === "VERIFIED" ||
            governmentId.status === "REJECTED" ||
            governmentId.status === "EXPIRED",

          eligibleForRevocation:
            governmentId.isVerified,
        },

        {
          type: "FACE_VERIFICATION",

          verificationId:
            faceVerification.id,

          status:
            faceVerification.status,

          eligibleForManualReview: false,

          eligibleForReverification:
            faceVerification.status === "VERIFIED" ||
            faceVerification.status === "REJECTED" ||
            faceVerification.status === "EXPIRED",

          eligibleForRevocation:
            faceVerification.isVerified,
        },

        {
          type: "VIDEO_VERIFICATION",

          verificationId:
            videoVerification.id,

          status:
            videoVerification.status,

          eligibleForManualReview: false,

          eligibleForReverification:
            videoVerification.status === "VERIFIED" ||
            videoVerification.status === "REJECTED" ||
            videoVerification.status === "EXPIRED",

          eligibleForRevocation:
            videoVerification.isVerified,
        },
      ],
    },
  };
};


export {
  getAdminUserMatches,
} from "./users.matches.service";


// ==========================================
// EXPORT WALLET SERVICE
// ==========================================

export {
  getAdminUserWallet,
} from "./users.wallet.service";

// ==========================================
// ADMIN USER PACKAGE SERVICE
// ==========================================

export {
  getAdminUserPackageService,
} from "./users.package.service";

// ==========================================
// ADMIN USER GIFTS SERVICE
// ==========================================

export {
  getAdminUserGifts,
} from "./users.gifts.service";

// ==========================================
// ADMIN USER EVENTS SERVICE
// ==========================================

export {
  getAdminUserEventsService,
} from "./users.events.service";
// ==========================================
// GET SINGLE USER 
// ==========================================

export const getSingleUser = async (id: string) => {
  const now = new Date();

  // ==========================================
  // 1. FETCH USER OVERVIEW DATA
  // ==========================================

  const user = await prisma.user.findUnique({
    where: { id },

    select: {
      // Basic identity

      id: true,
      full_name: true,
      birth_date: true,
      gender: true,
      gender_option: true,
      height: true,
      looking_for: true,
      looking_for_option: true,

      // Account

      email: true,
      phone_number: true,
      is_phone_verified: true,
      referralCode: true,
      account_status: true,
      created_at: true,
      updated_at: true,
      last_active_at: true,
      paused_at: true,
      pause_reason: true,
      deleted_at: true,

      // Onboarding

      onboarding_step: true,
      next_step: true,
      onboarding_completed: true,
      profile_completion: true,

      // Trust and activity

      trust_score: true,
      badge_count: true,
      activity_status: true,
      active_days_7: true,
      show_activity: true,

      // Profile

      profile: {
        select: {
          interested_in: true,
          sexual_orientation: true,
          country: true,
          state: true,
          city: true,
          area: true,
          max_distance_km: true,

          religion: {
            select: {
              id: true,
              name: true,
            },
          },

          community: {
            select: {
              id: true,
              name: true,
            },
          },

          languages: {
            select: {
              language: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
      },

      // Relationship intention

      intention: {
        select: {
          id: true,
          option: true,
          optDescription: true,
        },
      },

      // About and personality

      about: {
        select: {
          maritalStatus: true,
          childStatus: true,
          numberOfChildren: true,
          childLivingArrangement: true,
          livingSituation: true,
          zodiac: true,
          loveLanguage: true,
          communicationStyle: true,
        },
      },

      // Education and career

      eduWork: {
        select: {
          highestEdu: true,
          degree: true,
          collegeName: true,
          graduationYear: true,
          companyName: true,
          bigDreams: true,

          profession: {
            select: {
              id: true,
              name: true,
            },
          },

          employmentType: {
            select: {
              id: true,
              name: true,
            },
          },

          experience: {
            select: {
              id: true,
              title: true,
            },
          },

          ambition: {
            select: {
              id: true,
              title: true,
            },
          },

          salaryRange: {
            select: {
              id: true,
              title: true,
            },
          },
        },
      },

      // Family background

      familyProfile: {
        select: {
          familyStatus: {
            select: {
              id: true,
              value: true,
            },
          },

          familyType: {
            select: {
              id: true,
              value: true,
            },
          },

          fatherOccupation: {
            select: {
              id: true,
              value: true,
            },
          },

          fatherOrganisation: {
            select: {
              id: true,
              value: true,
            },
          },

          motherOccupation: {
            select: {
              id: true,
              value: true,
            },
          },

          motherOrganisation: {
            select: {
              id: true,
              value: true,
            },
          },

          familyHome: {
            select: {
              id: true,
              value: true,
            },
          },

          nativePlace: {
            select: {
              id: true,
              value: true,
            },
          },

          familyIncome: {
            select: {
              id: true,
              title: true,
            },
          },

          siblings: {
            select: {
              id: true,

              siblingType: {
                select: {
                  id: true,
                  value: true,
                },
              },

              marital: {
                select: {
                  id: true,
                  value: true,
                },
              },

              occupation: {
                select: {
                  id: true,
                  value: true,
                },
              },
            },

            orderBy: {
              createdAt: "asc",
            },
          },
        },
      },

      // Lifestyle and interests

      answer: {
        select: {
          id: true,
          question_id: true,
          option_id: true,
          description: true,

          question: {
            select: {
              id: true,
              key: true,
              title: true,
              screen: true,
              category: true,
            },
          },

          option: {
            select: {
              id: true,
              value: true,
              label: true,
            },
          },
        },

        orderBy: {
          created_at: "asc",
        },
      },

      // Skills

      skills: {
        select: {
          skill: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },

      // Bio

      bio: {
        select: {
          bio: true,
        },
      },

      // Prompts

      userPrompts: {
        select: {
          id: true,
          promptId: true,
          answer: true,
          displayOrder: true,

          prompt: {
            select: {
              id: true,
              question: true,
            },
          },
        },

        orderBy: {
          displayOrder: "asc",
        },
      },

      // Profile photos

      photos: {
        select: {
          id: true,
          media_url: true,
          media_type: true,
          is_primary: true,
          order: true,
          created_at: true,
        },

        orderBy: [
          { is_primary: "desc" },
          { order: "asc" },
          { created_at: "asc" },
        ],
      },

      // Verification summary only

      verifications: {
        select: {
          type: true,
          status: true,
          expiresAt: true,
        },
      },

      // Current relationships only

      relationshipsAsUser1: {
        where: {
          status: "ACTIVE",
        },

        select: {
          id: true,
          tag: true,
          status: true,
          startedAt: true,

          user2: {
            select: {
              id: true,
              full_name: true,
              birth_date: true,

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
            },
          },
        },

        orderBy: {
          startedAt: "desc",
        },
      },

      relationshipsAsUser2: {
        where: {
          status: "ACTIVE",
        },

        select: {
          id: true,
          tag: true,
          status: true,
          startedAt: true,

          user1: {
            select: {
              id: true,
              full_name: true,
              birth_date: true,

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
            },
          },
        },

        orderBy: {
          startedAt: "desc",
        },
      },

      // Latest device information

      sessions: {
        select: {
          deviceName: true,
          userAgent: true,
          isActive: true,
          createdAt: true,
          expiresAt: true,
          logoutAt: true,
        },

        orderBy: {
          createdAt: "desc",
        },

        take: 1,
      },

      // Privacy settings

      privacySettings: {
        select: {
          ghostMode: true,
          hideFromContacts: true,
          messagePermission: true,
        },
      },

      // Summary counts

      _count: {
        select: {
          reportsReceived: true,

          relationshipTagProposalsReceived: {
            where: {
              status: "PENDING",
            },
          },

          relationshipTagProposalsSent: {
            where: {
              status: "PENDING",
            },
          },
        },
      },
    },
  });

  if (!user) {
    throw new Error("User not found");
  }

  // ==========================================
  // 2. AGE AND HEIGHT
  // ==========================================

  const age = getUserAge(user.birth_date);

  let heightFormatted: string | null = null;

  if (user.height !== null && user.height > 0) {
    const totalInches = Math.round(
      user.height / 2.54
    );

    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;

    heightFormatted = `${feet}' ${inches}"`;
  }

  // ==========================================
  // 3. PROFILE PHOTO
  // ==========================================

  const profilePhoto =
    user.photos.find(
      (photo) => photo.media_type === "IMAGE"
    )?.media_url ?? null;

  // ==========================================
  // 4. USER PRESENCE
  // ==========================================

  let isOnline: boolean | null = null;

  let lastActiveAt: Date | null =
    user.last_active_at;

  try {
    const presenceMap = await getUsersPresence([
      user.id,
    ]);

    const presence = presenceMap[user.id];

    if (presence) {
      isOnline = presence.isOnline ?? false;

      lastActiveAt =
        presence.lastActiveAt ??
        user.last_active_at;
    }
  } catch (error) {
    console.error(
      "USER OVERVIEW PRESENCE ERROR:",
      error
    );
  }

  const lastSeen = lastActiveAt
    ? formatLastSeen(lastActiveAt)
    : null;

  // ==========================================
  // 5. VERIFICATION SUMMARY
  // ==========================================

  const verifiedRecords = user.verifications.filter(
    (verification) =>
      verification.status === "VERIFIED" &&
      (
        verification.expiresAt === null ||
        verification.expiresAt > now
      )
  );

  const verifiedCount = verifiedRecords.length;

  const isVerified = verifiedCount > 0;

  const isIdentityVerified = verifiedRecords.some(
    (verification) =>
      verification.type === "GOVERNMENT_ID"
  );

  // ==========================================
  // 6. LIFESTYLE AND INTERESTS
  // ==========================================

  const formatAnswer = (
    item: (typeof user.answer)[number]
  ): UserOverviewAnswer => ({
    id: item.id,
    questionId: item.question_id,
    questionKey: item.question.key,
    questionTitle: item.question.title,
    optionId: item.option_id,
    optionValue: item.option.value,
    optionLabel: item.option.label,
    description: item.description,
  });

  const lifestyleAnswers = user.answer.filter(
    (item) =>
      item.question.screen === "LIFESTYLE"
  );

  const getLifestyleValue = (
    questionKey: string
  ): string | null => {
    const answers = lifestyleAnswers.filter(
      (item) =>
        item.question.key.toLowerCase() ===
        questionKey.toLowerCase()
    );

    if (!answers.length) {
      return null;
    }

    return answers
      .map((item) => item.option.label)
      .join(", ");
  };

  const lifestyle = {
    drinking: getLifestyleValue("drinking"),
    smoking: getLifestyleValue("smoking"),
    workout: getLifestyleValue("workout"),
    diet: getLifestyleValue("diet"),
    pets: getLifestyleValue("pets"),
    sleep: getLifestyleValue("sleep"),
    travel: getLifestyleValue("travel"),

    answers: lifestyleAnswers.map(formatAnswer),
  };

  const interests = user.answer
    .filter(
      (item) =>
        (
          item.question.screen === "THINGS_U_LOVE" ||
          item.question.screen === "INTEREST_HOBBY"
        ) &&
        item.question.key.toLowerCase() !== "vip"
    )
    .map(formatAnswer);

  const skills = user.skills.map(
    (item) => item.skill
  );

  // ==========================================
  // 7. CURRENT COMMITMENT
  // ==========================================

  const activeRelationships = [
    ...user.relationshipsAsUser1.map(
      (relationship) => ({
        id: relationship.id,
        tag: relationship.tag,
        status: relationship.status,
        startedAt: relationship.startedAt,

        partner: {
          id: relationship.user2.id,
          fullName: relationship.user2.full_name,

          age: getUserAge(
            relationship.user2.birth_date
          ),

          profilePhoto:
            relationship.user2.photos[0]
              ?.media_url ?? null,
        },
      })
    ),

    ...user.relationshipsAsUser2.map(
      (relationship) => ({
        id: relationship.id,
        tag: relationship.tag,
        status: relationship.status,
        startedAt: relationship.startedAt,

        partner: {
          id: relationship.user1.id,
          fullName: relationship.user1.full_name,

          age: getUserAge(
            relationship.user1.birth_date
          ),

          profilePhoto:
            relationship.user1.photos[0]
              ?.media_url ?? null,
        },
      })
    ),
  ].sort(
    (a, b) =>
      b.startedAt.getTime() -
      a.startedAt.getTime()
  );

  const currentRelationship =
    activeRelationships[0] ?? null;

  const relationshipStatus =
    currentRelationship?.tag ?? "SINGLE";

  const hasActiveRelationship =
    activeRelationships.length > 0;

  // ==========================================
  // 8. LATEST DEVICE
  // ==========================================

  const latestSession =
    user.sessions[0] ?? null;

  const device = latestSession
    ? {
        deviceName: latestSession.deviceName,
        userAgent: latestSession.userAgent,

        isActive:
          latestSession.isActive &&
          latestSession.expiresAt > now &&
          latestSession.logoutAt === null,

        lastLoginAt: latestSession.createdAt,
      }
    : null;

  // ==========================================
  // 9. FAMILY BACKGROUND
  // ==========================================

  const familyBackground = user.familyProfile
    ? {
        familyStatus:
          user.familyProfile.familyStatus
            ?.value ?? null,

        familyType:
          user.familyProfile.familyType
            ?.value ?? null,

        fatherOccupation:
          user.familyProfile.fatherOccupation
            ?.value ?? null,

        fatherOrganisation:
          user.familyProfile.fatherOrganisation
            ?.value ?? null,

        motherOccupation:
          user.familyProfile.motherOccupation
            ?.value ?? null,

        motherOrganisation:
          user.familyProfile.motherOrganisation
            ?.value ?? null,

        familyHome:
          user.familyProfile.familyHome
            ?.value ?? null,

        nativePlace:
          user.familyProfile.nativePlace
            ?.value ?? null,

        familyIncome:
          user.familyProfile.familyIncome
            ?.title ?? null,

        siblings:
          user.familyProfile.siblings.map(
            (sibling) => ({
              id: sibling.id,

              siblingType:
                sibling.siblingType.value,

              marital:
                sibling.marital?.value ?? null,

              occupation:
                sibling.occupation?.value ?? null,
            })
          ),
      }
    : null;

  // ==========================================
  // 10. FINAL OVERVIEW RESPONSE - 9 SECTIONS
  // ==========================================

  return {
    // Common header details

    id: user.id,
    fullName: user.full_name,
    profilePhoto,
    age,
    gender: user.gender,

    // ========================================
    // SECTION 1 - PROFILE & ONBOARDING
    // ========================================

    profileOnboarding: {
      identity: {
        fullName: user.full_name,

        birthDate: formatBirthDate(
          user.birth_date
        ),

        age,
        gender: user.gender,
        genderOption: user.gender_option,
        height: user.height,
        heightFormatted,

        interestedIn:
          user.profile?.interested_in ?? null,

        sexualOrientation:
          user.profile?.sexual_orientation ?? null,

        zodiac: user.about?.zodiac ?? null,

        religion:
          user.profile?.religion?.name ?? null,

        community:
          user.profile?.community?.name ?? null,

        languages:
          user.profile?.languages.map(
            (item) => item.language.name
          ) ?? [],
      },

      location: {
        country: user.profile?.country ?? null,
        state: user.profile?.state ?? null,
        city: user.profile?.city ?? null,
        area: user.profile?.area ?? null,

        maxDistanceKm:
          user.profile?.max_distance_km ?? null,
      },

      relationshipIntent: {
        intention: user.intention,

        lookingFor: user.looking_for,

        lookingForOption:
          user.looking_for_option,

        maritalStatus:
          user.about?.maritalStatus ?? null,

        childStatus:
          user.about?.childStatus ?? null,

        numberOfChildren:
          user.about?.numberOfChildren ?? null,

        childLivingArrangement:
          user.about?.childLivingArrangement ??
          null,

        livingSituation:
          user.about?.livingSituation ?? null,
      },

      personality: {
        loveLanguage:
          user.about?.loveLanguage ?? null,

        communicationStyle:
          user.about?.communicationStyle ?? null,
      },

      onboarding: {
        currentStep: user.onboarding_step,
        nextStep: user.next_step,
        isCompleted: user.onboarding_completed,
        profileCompletion: user.profile_completion,
      },
    },

    // ========================================
    // SECTION 2 - ACCOUNT & CONTACT
    // ========================================

    accountContact: {
      memberId: user.id,
      email: user.email,
      phoneNumber: user.phone_number,
      isPhoneVerified: user.is_phone_verified,
      referralCode: user.referralCode,

      memberSince: user.created_at,
      updatedAt: user.updated_at,

      accountStatus: user.account_status,
      pausedAt: user.paused_at,
      pauseReason: user.pause_reason,
      deletedAt: user.deleted_at,

      isOnline,
      lastActiveAt,
      lastSeen,

      activityStatus: user.activity_status,
      activeDays7: user.active_days_7,

      device,
    },

    // ========================================
    // SECTION 3 - COMMITMENT & EXCLUSIVITY
    // ========================================

    commitment: {
      relationshipStatus,
      hasActiveRelationship,

      selfSetIntent:
        user.intention?.option ?? null,

      currentRelationship,

      activeRelationshipCount:
        activeRelationships.length,

      pendingRequestsReceived:
        user._count.relationshipTagProposalsReceived,

      pendingRequestsSent:
        user._count.relationshipTagProposalsSent,

      isIdentityVerified,
    },

    // ========================================
    // SECTION 4 - PROFILE PHOTOS
    // ========================================

    profilePhotos: {
      profilePhoto,

      totalUploaded: user.photos.length,

      totalImages: user.photos.filter(
        (photo) => photo.media_type === "IMAGE"
      ).length,

      photos: user.photos.map((photo) => ({
        id: photo.id,
        mediaUrl: photo.media_url,
        mediaType: photo.media_type,
        isPrimary: photo.is_primary,
        order: photo.order,
        uploadedAt: photo.created_at,
      })),
    },

    // ========================================
    // SECTION 5 - EDUCATION & CAREER
    // ========================================

    educationCareer: user.eduWork
      ? {
          highestEducation:
            user.eduWork.highestEdu,

          degree: user.eduWork.degree,

          institution:
            user.eduWork.collegeName,

          graduationYear:
            user.eduWork.graduationYear,

          profession:
            user.eduWork.profession?.name ??
            null,

          companyName:
            user.eduWork.companyName,

          employmentType:
            user.eduWork.employmentType
              ?.name ?? null,

          experience:
            user.eduWork.experience?.title ??
            null,

          salaryRange:
            user.eduWork.salaryRange?.title ??
            null,

          ambition:
            user.eduWork.ambition?.title ??
            null,

          bigDreams: user.eduWork.bigDreams,
        }
      : null,

    // ========================================
    // SECTION 6 - FAMILY BACKGROUND
    // ========================================

    familyBackground,

    // ========================================
    // SECTION 7 - LIFESTYLE & INTERESTS
    // ========================================

    lifestyleInterests: {
      lifestyle,
      interests,
      skills,
    },

    // ========================================
    // SECTION 8 - BIO & PROMPTS
    // ========================================

    bioPrompts: {
      bio: user.bio?.bio ?? null,

      totalPrompts: user.userPrompts.length,

      prompts: user.userPrompts.map(
        (item) => ({
          id: item.id,
          promptId: item.promptId,
          question: item.prompt.question,
          answer: item.answer,
          displayOrder: item.displayOrder,
        })
      ),
    },

    // ========================================
    // SECTION 9 - PRIVACY & ACCOUNT FLAGS
    // ========================================

    privacyAccountFlags: {
      isIdentityVerified,
      isPhoneVerified: user.is_phone_verified,
      isVerified,
      verifiedCount,

      trustScore: user.trust_score,
      badgeCount: user.badge_count,

      accountStatus: user.account_status,

      relationshipStatus,

      reportsReceived:
        user._count.reportsReceived,

      ghostMode:
        user.privacySettings?.ghostMode ??
        null,

      hideFromContacts:
        user.privacySettings?.hideFromContacts ??
        null,

      messagePermission:
        user.privacySettings?.messagePermission ??
        null,

      showActivity: user.show_activity,
    },
  };
};

