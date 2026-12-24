import { ActivityStatus, BoostEventType, Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import { buildFilterQuery } from "../../../utils/feedFilter.util";
import { formatLastSeen } from "../../../utils/lastSeen";
import { getUsersPresence } from "../../lastActivity/lastActivity.service";
import {
  CurrentUser,
  DeletedUserResponse,
  FeedParams,
  UserFeedResponse,
} from "./feed.types";
import { redis } from "../../../lib/redis";
import { trackBoostEvent } from "../../boost/boost.tracker";
import { ACTIVITY_TAGS, FeedActivity, maskAge, maskName } from "./feed.helper";
import { getMatchScoresForUsers } from "../../match-score/match-score.service";

// =========================
// HELPERS
// =========================
const CACHE_TTL = 604800;

type UserSiblingWithDetails = Prisma.UserSiblingGetPayload<{
  include: {
    siblingType: true;
    occupation: true;
    marital: true;
  };
}>;

type FeedCursorMode = "LOCATION" | "FALLBACK";

export const calculateAge = (
  birthDate: Date | string | null,
): number | null => {
  if (!birthDate) return null;

  const dob = birthDate instanceof Date ? birthDate : new Date(birthDate);

  if (isNaN(dob.getTime())) {
    return null;
  }

  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age--;
  }

  return age;
};

export const getGenderFromInterest = (myInterest?: string): string[] => {
  const value = myInterest?.toUpperCase();
  const allGenders = ["MEN", "WOMEN", "NON_BINARY", "PREFER_NOT_TO_SAY"];
  if (!value || value === "EVERYONE") return allGenders;
  return allGenders.includes(value) ? [value] : allGenders;
};

export const getOrientationCompatibility = (
  orientation?: string | null,
): string[] => {
  const map: Record<string, string[]> = {
    STRAIGHT: ["STRAIGHT", "BISEXUAL", "PANSEXUAL", "QUEER", "NOT_LISTED"],
    GAY: ["GAY", "BISEXUAL", "PANSEXUAL", "QUEER", "NOT_LISTED"],
    LESBIAN: ["LESBIAN", "BISEXUAL", "PANSEXUAL", "QUEER", "NOT_LISTED"],
    BISEXUAL: [
      "STRAIGHT",
      "GAY",
      "LESBIAN",
      "BISEXUAL",
      "PANSEXUAL",
      "QUEER",
      "NOT_LISTED",
    ],
    PANSEXUAL: [
      "STRAIGHT",
      "GAY",
      "LESBIAN",
      "BISEXUAL",
      "PANSEXUAL",
      "DEMISEXUAL",
      "QUEER",
      "NOT_LISTED",
    ],
    DEMISEXUAL: [
      "STRAIGHT",
      "GAY",
      "LESBIAN",
      "BISEXUAL",
      "PANSEXUAL",
      "DEMISEXUAL",
      "QUEER",
      "NOT_LISTED",
    ],
    QUEER: [
      "STRAIGHT",
      "GAY",
      "LESBIAN",
      "BISEXUAL",
      "PANSEXUAL",
      "DEMISEXUAL",
      "QUEER",
      "NOT_LISTED",
    ],
    ASEXUAL: ["ASEXUAL", "NOT_LISTED"],
    AROMATIC: ["AROMATIC", "NOT_LISTED"],
    NOT_LISTED: [
      "STRAIGHT",
      "GAY",
      "LESBIAN",
      "BISEXUAL",
      "PANSEXUAL",
      "DEMISEXUAL",
      "QUEER",
      "ASEXUAL",
      "AROMATIC",
      "NOT_LISTED",
    ],
  };
  return map[orientation?.toUpperCase() ?? ""] ?? [];
};

// =========================
// CONFIG
// =========================
const ALL_INTEREST_VALUES = [
  "MEN",
  "WOMEN",
  "NON_BINARY",
  "PREFER_NOT_TO_SAY",
  "EVERYONE",
];

const NEW_USER_BOOST_HOURS = 48;
const DEFAULT_PAGE_LIMIT = 25;

// const FREE_DAILY_PROFILE_LIMIT = 5;
// const PAID_DAILY_PROFILE_LIMIT = 25;

const FREE_LOCKED_PROFILE_COUNT = 20;
const LOCKED_PREVIEW_COUNT = 3;
const OVERFETCH = 1.5;
const MAX_ROUNDS = 5;

// =========================
// CURSOR (keyset)
// =========================
type Cursor = { k: number; id: string; mode?: FeedCursorMode };

const encodeCursor = (c: Cursor): string =>
  Buffer.from(JSON.stringify(c)).toString("base64url");

const decodeCursor = (raw?: string | null): Cursor | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof parsed?.k === "number" && typeof parsed?.id === "string") {
      return parsed as Cursor;
    }
    return null;
  } catch {
    return null;
  }
};

export const getFeedService = async ({
  userId,
  cursor,
  limit,
  filters,
}: FeedParams) => {
  const requestedLimit = limit ?? DEFAULT_PAGE_LIMIT;

  let decodedCursor = decodeCursor(cursor as string | undefined);

  const now = new Date();

  const todayStart = new Date(now);

  todayStart.setHours(0, 0, 0, 0);

  const tomorrowStart = new Date(todayStart);

  tomorrowStart.setDate(tomorrowStart.getDate() + 1);

  // ========================================================
  // CURRENT USER
  // ========================================================

  const USER_CACHE_TTL = 60 * 10;

  const USER_CACHE_KEY = `feed:user:${userId}`;

  const currentUserPromise = async () => {
    const cached = await redis.get<any>(USER_CACHE_KEY);

    if (cached) {
      return cached;
    }

    const user = await prisma.user.findUnique({
      where: {
        id: userId,
      },

      select: {
        id: true,
        gender: true,
        show_activity: true,
        profile: {
          select: {
            interested_in: true,

            sexual_orientation: true,

            latitude: true,

            longitude: true,

            max_distance_km: true,
          },
        },
      },
    });

    if (user) {
      await redis.set(USER_CACHE_KEY, user, {
        ex: USER_CACHE_TTL,
      });
    }

    return user;
  };

  // ========================================================
  // DATE FORMAT
  // ========================================================

  const formatBirthDate = (date: Date | string | null): string | null => {
    if (!date) {
      return null;
    }

    const d = new Date(date);

    if (isNaN(d.getTime())) {
      return null;
    }

    const day = String(d.getDate()).padStart(2, "0");

    const month = String(d.getMonth() + 1).padStart(2, "0");

    const year = d.getFullYear();

    return `${day}-${month}-${year}`;
  };

  // ========================================================
  // DB HEALTH CHECK
  // ========================================================

  const start = performance.now();

  await prisma.$queryRaw`
      SELECT 1;
    `;

  // ========================================================
  // LOAD CURRENT USER
  // ========================================================

  const start1 = performance.now();

  const [currentUser] = await Promise.all([currentUserPromise()]);

  if (!currentUser || !currentUser.profile) {
    throw new Error("User profile not found");
  }

  // ========================================================
  // VIP PACKAGE CHECK
  // ========================================================

  const activeVipPackage = await prisma.userPackage.findFirst({
    where: {
      user_id: userId,

      status: "ACTIVE",

      package: {
        name: {
          in: ["VIP", "VIP_ELITE"],
        },
      },

      OR: [
        {
          endDate: null,
        },

        {
          endDate: {
            gt: new Date(),
          },
        },
      ],
    },

    select: {
      id: true,

      package: {
        select: {
          name: true,
        },
      },
    },
  });

  const hasActiveVip = !!activeVipPackage;

  // ========================================================
  // FEED DAILY LIMIT PACKAGE CHECK
  // VIP + VIP_ELITE + PREMIUM
  // ========================================================

  const activeFeedPackage = await prisma.userPackage.findFirst({
    where: {
      user_id: userId,

      status: "ACTIVE",

      package: {
        name: {
          in: ["VIP", "VIP_ELITE", "PREMIUM"],
        },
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
      id: true,

      package: {
        select: {
          name: true,
        },
      },
    },

    orderBy: {
      startDate: "desc",
    },
  });

  const hasActiveFeedPackage = !!activeFeedPackage;
  const isFreeUser = !hasActiveFeedPackage;

  // ==========================================
  // GET DYNAMIC PROFILE LIMITS FROM ADMIN
  // ==========================================

  const globalAmount = await prisma.globalAmount.findFirst({
    select: {
      freeProfileLimit: true,
      premiumProfileLimit: true,
      vipProfileLimit: true,
      vipEliteProfileLimit: true,
    },
  });

  if (!globalAmount) {
    throw new Error("Global profile limit configuration not found");
  }

  const activePackageName = activeFeedPackage?.package?.name ?? "FREE";

  // ========================================================
  // PACKAGE BASED FEED VISIBILITY
  // ========================================================

  const isVipDiscoveryPool =
    activePackageName === "VIP" || activePackageName === "VIP_ELITE";

  // ==========================================
  // PACKAGE BASED DAILY LIMIT
  // ==========================================

  let dailyProfileLimit: number;

  switch (activePackageName) {
    case "PREMIUM":
      dailyProfileLimit = globalAmount.premiumProfileLimit;
      break;

    case "VIP":
      dailyProfileLimit = globalAmount.vipProfileLimit;
      break;

    case "VIP_ELITE":
      dailyProfileLimit = globalAmount.vipEliteProfileLimit;
      break;

    default:
      dailyProfileLimit = globalAmount.freeProfileLimit;
      break;
  }

  // ==========================================
  // PAGE LIMIT
  // ==========================================

  const pageLimit = isFreeUser
    ? Math.max(dailyProfileLimit + FREE_LOCKED_PROFILE_COUNT, 1)
    : Math.max(1, Math.min(requestedLimit, dailyProfileLimit));

  // ==========================================
  // TODAY'S DATE (INDIA TIMEZONE)
  // ==========================================

  const indiaDateParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = indiaDateParts.find((p) => p.type === "year")!.value;
  const month = indiaDateParts.find((p) => p.type === "month")!.value;
  const day = indiaDateParts.find((p) => p.type === "day")!.value;

  // PostgreSQL @db.Date compatible
  const viewDate = new Date(`${year}-${month}-${day}T00:00:00.000Z`);

  // ==========================================
  // FETCH TODAY'S DAILY FEED VIEWS
  // ==========================================

  const todayFeedViews = await prisma.userDailyFeedView.findMany({
    where: {
      userId,
      viewDate: viewDate,
    },
    select: {
      targetUserId: true,
    },
  });

  // ==========================================
  // UNIQUE PROFILES VIEWED TODAY
  // ==========================================

  const seenTodayIds = new Set(todayFeedViews.map((item) => item.targetUserId));

  const seenToday = seenTodayIds.size;

  // ==========================================
  // REMAINING DAILY PROFILE LIMIT
  // ==========================================

  const remainingToday = Math.max(dailyProfileLimit - seenToday, 0);
  // ========================================================
  // FREE USER DAILY LIMIT BOUNDARY
  // ========================================================

  const isDailyLimitReached = remainingToday === 0;

  const shouldRetainLastProfile =
    isFreeUser && isDailyLimitReached && seenToday > 0;

  // ========================================================
  // RESET CURSOR FOR DAILY LIMIT BOUNDARY
  // ========================================================

  if (shouldRetainLastProfile) {
    decodedCursor = null;
  }

  // ========================================================
  // GET LAST SWIPED PROFILE OF TODAY
  // ========================================================

  let lastSwipedProfileId: string | null = null;

  if (shouldRetainLastProfile) {
    const lastDailyView = await prisma.userDailyFeedView.findFirst({
      where: {
        userId,
        viewDate,
      },

      orderBy: {
        createdAt: "desc",
      },

      select: {
        targetUserId: true,
      },
    });

    lastSwipedProfileId = lastDailyView?.targetUserId ?? null;
  }

  // ========================================================
  // BASIC USER PREFERENCES
  // ========================================================

  const { interested_in, sexual_orientation } = currentUser.profile;

  const { gender } = currentUser;

  if (!gender || !interested_in) {
    throw new Error("Required fields missing");
  }

  const myGender = gender.toUpperCase();

  const myInterest = interested_in.toUpperCase();

  const myOrientation = (sexual_orientation ?? "").toUpperCase();

  const orientationGenderOptions = getOrientationCompatibility(myOrientation);

  // ========================================================
  // SAFE COORDINATE HANDLING
  // ========================================================

  const rawLatitude = currentUser.profile.latitude;

  const rawLongitude = currentUser.profile.longitude;

  /**
   * Convert coordinates safely.
   *
   * IMPORTANT:
   * Number(null) === 0
   * Number(undefined) === NaN
   *
   * So first check null/undefined,
   * then convert.
   */
  const myLatitude =
    rawLatitude !== null && rawLatitude !== undefined
      ? Number(rawLatitude)
      : null;

  const myLongitude =
    rawLongitude !== null && rawLongitude !== undefined
      ? Number(rawLongitude)
      : null;

  /**
   * Valid location rules:
   *
   * 1. latitude exists
   * 2. longitude exists
   * 3. both are finite numbers
   * 4. latitude is between -90 and 90
   * 5. longitude is between -180 and 180
   * 6. (0, 0) is treated as missing location
   */
  const validCurrentUserCoordinates =
    myLatitude !== null &&
    myLongitude !== null &&
    Number.isFinite(myLatitude) &&
    Number.isFinite(myLongitude) &&
    myLatitude >= -90 &&
    myLatitude <= 90 &&
    myLongitude >= -180 &&
    myLongitude <= 180 &&
    !(myLatitude === 0 && myLongitude === 0);

  // ========================================================
  // PRECOMPUTE MATCH FILTERS
  // ========================================================

  // const genderFilter = getGenderFromInterest(myInterest);

  // const interestedInFilter = ALL_INTEREST_VALUES.filter((v) =>
  //   getGenderFromInterest(v).includes(myGender),
  // );

  // ========================================================
  // PRECOMPUTE MATCH FILTERS
  // ONBOARDING + EXTERNAL FILTER OVERRIDE
  // ========================================================

  const externalInterest = filters?.interestedIn?.trim().toUpperCase();

  const allowedInterests = [
    "MEN",
    "WOMEN",
    "NON_BINARY",
    "PREFER_NOT_TO_SAY",
    "EVERYONE",
    "ANY",
  ];

  if (externalInterest && !allowedInterests.includes(externalInterest)) {
    throw new Error("Invalid interestedIn filter");
  }

  // External filter overrides onboarding preference
  // only for this feed request.
  const effectiveInterest = externalInterest || myInterest;

  const genderFilter = getGenderFromInterest(
    effectiveInterest === "ANY" ? "EVERYONE" : effectiveInterest,
  );

  // Target user must be interested in current user's gender.
  const interestedInFilter = ALL_INTEREST_VALUES.filter((value) =>
    getGenderFromInterest(value).includes(myGender),
  );

  // Keep existing orientation restriction when no external
  // interestedIn filter is provided.
  const shouldApplyOnboardingOrientation = !externalInterest;

  // ========================================================
  // VIP FILTER: AMBITION
  // ========================================================

  if (filters?.ambitionIds && filters.ambitionIds.length > 0) {
    if (!hasActiveVip) {
      return {
        users: [],

        nextCursor: null,

        filterRestricted: true,

        message:
          "Ambition filter is available only for VIP and VIP Elite users.",
      };
    }
  }

  // ========================================================
  // VIP FILTER: LIKED ME FIRST
  // ========================================================
  if (filters?.likedMeFirst === true && !hasActiveVip) {
    return {
      users: [],
      nextCursor: null,
      filterRestricted: true,
      message: "Liked Me First filter is available only for VIP and VIP Elite users.",
    };
  }

  // ========================================================
  // VIP FILTER: TRUST SCORE
  // ========================================================
  if (filters?.trustScoreMin !== undefined || filters?.trustScoreMax !== undefined) {
    if (!hasActiveVip) {
      return {
        users: [],
        nextCursor: null,
        filterRestricted: true,
        message: "Trust score filter is available only for VIP and VIP Elite users.",
      };
    }

    const { trustScoreMin, trustScoreMax } = filters;
    if (
      [trustScoreMin, trustScoreMax].some(
        (value) =>
          value !== undefined &&
          (!Number.isInteger(value) || value < 0 || value > 100),
      ) ||
      (trustScoreMin !== undefined && trustScoreMax !== undefined && trustScoreMin > trustScoreMax)
    ) {
      return {
        users: [],
        nextCursor: null,
        message: "Invalid trust score range. Trust score must be between 0 and 100.",
      };
    }
  }

  // ========================================================
  // VIP FILTER: SALARY RANGE
  // ========================================================
  if (filters?.salaryMin !== undefined || filters?.salaryMax !== undefined) {
    if (!hasActiveVip) {
      return {
        users: [],
        nextCursor: null,
        filterRestricted: true,
        message: "Salary range filter is available only for VIP and VIP Elite users.",
      };
    }

    const { salaryMin, salaryMax } = filters;
    if (
      [salaryMin, salaryMax].some(
        (value) =>
          value !== undefined &&
          (!Number.isInteger(value) || value < 0 || value > 2147483647),
      ) ||
      (salaryMin !== undefined && salaryMax !== undefined && salaryMin > salaryMax)
    ) {
      return {
        users: [],
        nextCursor: null,
        message: "Invalid salary range.",
      };
    }
  }

  // ========================================================
  // VIP FILTER: FAMILY INCOME
  // ========================================================

  let familyIncomeIds: number[] = [];

  if (
    filters?.familyIncomeMin !== undefined ||
    filters?.familyIncomeMax !== undefined
  ) {
    if (!hasActiveVip) {
      return {
        users: [],

        nextCursor: null,

        filterRestricted: true,

        message:
          "Family income filter is available only for VIP and VIP Elite users.",
      };
    }

    const minAmount = filters.familyIncomeMin ?? 0;

    const maxAmount = filters.familyIncomeMax ?? Number.MAX_SAFE_INTEGER;

    const matchingIncomeRanges = await prisma.familyIncome.findMany({
      where: {
        active: true,

        AND: [
          {
            minAmount: {
              lte: maxAmount,
            },
          },

          {
            OR: [
              {
                maxAmount: null,
              },

              {
                maxAmount: {
                  gte: minAmount,
                },
              },
            ],
          },
        ],
      },

      select: {
        id: true,

        title: true,

        minAmount: true,

        maxAmount: true,
      },
    });

    familyIncomeIds = matchingIncomeRanges.map((income) => income.id);
  }

  // ========================================================
  // VIP FILTER: NETWORKING INTENT
  // ========================================================

  if (filters?.networkingIntentIds && filters.networkingIntentIds.length > 0) {
    if (!hasActiveVip) {
      return {
        users: [],

        nextCursor: null,

        filterRestricted: true,

        message:
          "Networking Intent filter is available only for active VIP or VIP Elite users.",
      };
    }
  }

  // ========================================================
  // NORMAL FILTER QUERY
  // Includes location when frontend provides location
  // ========================================================

  const filterQuery = filters
    ? buildFilterQuery({
        ...filters,
        familyIncomeIds,
      })
    : {
        where: {},
      };

  const userFilters = Object.fromEntries(
    Object.entries(filterQuery.where || {}).filter(
      ([key]) => key !== "profile",
    ),
  );

  const profileFilters = filterQuery.where?.profile?.is || {};

  // ========================================================
  // MANUAL LOCATION CHECK
  // ========================================================

  const hasManualLocationFilter =
    !!filters?.location?.city ||
    !!filters?.location?.state ||
    !!filters?.location?.country;

  // ========================================================
  // RESOLVE MANUAL LOCATION → LAT/LNG
  // ========================================================

  let manualLocation: {
    latitude: number;
    longitude: number;
  } | null = null;

  if (hasManualLocationFilter) {
    const city = filters?.location?.city?.trim();

    const state = filters?.location?.state?.trim();

    const country = filters?.location?.country?.trim();

    if (!city) {
      throw new Error("City is required for manual location search");
    }

    const location = await prisma.locationMaster.findFirst({
      where: {
        active: true,

        city: {
          equals: city,
          mode: "insensitive",
        },

        ...(state
          ? {
              state: {
                equals: state,
                mode: "insensitive",
              },
            }
          : {}),

        ...(country
          ? {
              country: {
                equals: country,
                mode: "insensitive",
              },
            }
          : {}),
      },

      select: {
        latitude: true,
        longitude: true,
      },
    });

    if (!location) {
      throw new Error(`Location "${city}" not found`);
    }

    manualLocation = {
      latitude: Number(location.latitude),

      longitude: Number(location.longitude),
    };
  }

  // ========================================================
  // DISTANCE
  // ========================================================

  const distanceKm =
    filters?.distanceKm ??
    (hasManualLocationFilter
      ? 100
      : (currentUser.profile.max_distance_km ?? 1000));

  // ========================================================
  // FALLBACK FILTER QUERY
  // IMPORTANT:
  //
  // Remove ONLY:
  // - location
  // - distanceKm
  //
  // Keep:
  // - age
  // - height
  // - interests
  // - languages
  // - education
  // - profession
  // - zodiac
  // - lifestyle
  // - ambition
  // - income
  // - networking
  // - etc.
  // ========================================================

  let fallbackFilterQuery: any = {
    where: {},
  };

  if (filters) {
    const {
      location: _ignoredLocation,

      distanceKm: _ignoredDistance,

      ...filtersWithoutLocation
    } = filters;

    fallbackFilterQuery = buildFilterQuery({
      ...filtersWithoutLocation,

      familyIncomeIds,
    });
  }

  const fallbackUserFilters = Object.fromEntries(
    Object.entries(fallbackFilterQuery.where || {}).filter(
      ([key]) => key !== "profile",
    ),
  );

  const fallbackProfileFilters = fallbackFilterQuery.where?.profile?.is || {};

  // ========================================================
  // SQL MATCH CONDITIONS
  // ========================================================

  const likedMeFirstCondition =
    filters?.likedMeFirst === true
      ? Prisma.sql`
          AND EXISTS (
            SELECT 1
            FROM swipes incoming
            WHERE incoming."swiperId" = u.id
              AND incoming."targetUserId" = ${userId}::uuid
              AND incoming.action = 'LIKE'::"SwipeAction"
              AND incoming."isMutual" = FALSE
          )
        `
      : Prisma.empty;

  const matchConditions = Prisma.sql`
        u.deleted_at IS NULL
        AND u.account_status = 'ACTIVE'::"AccountStatus"
        AND u.onboarding_completed = TRUE
        AND u.id <> ${userId}::uuid
        AND NOT EXISTS (
          SELECT 1
          FROM "UserPrivacySettings" ups
          WHERE ups."userId" = u.id
            AND ups."ghostMode" = TRUE
        )
      
AND (
  CASE
    WHEN ${isVipDiscoveryPool}::boolean THEN

      EXISTS (
        SELECT 1
        FROM user_packages up
        INNER JOIN package pkg
          ON pkg.id = up."packageId"

        WHERE up.user_id = u.id
          AND up.status = 'ACTIVE'::"PackageStatus"
          AND up."startDate" <= ${now}
          AND (
            up."endDate" IS NULL
            OR up."endDate" > ${now}
          )
          AND pkg.name IN (
            'VIP'::"PackageType",
            'VIP_ELITE'::"PackageType"
          )
      )

    ELSE

      NOT EXISTS (
        SELECT 1
        FROM user_packages up
        INNER JOIN package pkg
          ON pkg.id = up."packageId"

        WHERE up.user_id = u.id
          AND up.status = 'ACTIVE'::"PackageStatus"
          AND up."startDate" <= ${now}
          AND (
            up."endDate" IS NULL
            OR up."endDate" > ${now}
          )
          AND pkg.name IN (
            'VIP'::"PackageType",
            'VIP_ELITE'::"PackageType"
          )
      )

  END
)
        AND NOT EXISTS (
          SELECT 1
          FROM swipes s
          WHERE
            s."swiperId" = ${userId}::uuid
            AND s."targetUserId" = u.id
        )

        ${likedMeFirstCondition}

        AND NOT EXISTS (
          SELECT 1
          FROM "ConversationParticipant" cp_me
          INNER JOIN "ConversationParticipant" cp_other
            ON cp_other."conversationId" = cp_me."conversationId"
          WHERE
            cp_me."userId" = ${userId}::uuid
            AND cp_other."userId" = u.id
        )

        AND NOT EXISTS (
          SELECT 1
          FROM "UserBlock" b
          WHERE
            (
              b."blockerId"::uuid = ${userId}::uuid
              AND b."blockedId"::uuid = u.id
            )
            OR
            (
              b."blockedId"::uuid = ${userId}::uuid
              AND b."blockerId"::uuid = u.id
            )
        )

        AND u.gender::text =
          ANY(
            ARRAY[
              ${Prisma.join(genderFilter)}
            ]::text[]
          )

        AND p.interested_in::text =
          ANY(
            ARRAY[
              ${Prisma.join(interestedInFilter)}
            ]::text[]
          )

       ${
         shouldApplyOnboardingOrientation && orientationGenderOptions.length > 0
           ? Prisma.sql`
          AND u.gender_option::text =
            ANY(
              ARRAY[
                ${Prisma.join(orientationGenderOptions)}
              ]::text[]
            )
        `
           : Prisma.empty
       }
      `;

      // ========================================================
// DEBUG NEXT PROFILE AVAILABILITY
// ========================================================

if (shouldRetainLastProfile) {
  const debugCandidates = await prisma.$queryRaw<
    {
      total_active: number;
      unswiped: number;
      gender_matched: number;
      eligible_candidates: number;
    }[]
  >`
    SELECT
      (
        SELECT COUNT(*)::int
        FROM users u
        JOIN user_profiles p
          ON p.user_id = u.id
        WHERE u.deleted_at IS NULL
          AND u.account_status = 'ACTIVE'::"AccountStatus"
          AND u.onboarding_completed = TRUE
          AND u.id <> ${userId}::uuid
      ) AS total_active,

      (
        SELECT COUNT(*)::int
        FROM users u
        JOIN user_profiles p
          ON p.user_id = u.id
        WHERE u.deleted_at IS NULL
          AND u.account_status = 'ACTIVE'::"AccountStatus"
          AND u.onboarding_completed = TRUE
          AND u.id <> ${userId}::uuid

          AND NOT EXISTS (
            SELECT 1
            FROM swipes s
            WHERE s."swiperId" = ${userId}::uuid
              AND s."targetUserId" = u.id
          )
      ) AS unswiped,

      (
        SELECT COUNT(*)::int
        FROM users u
        JOIN user_profiles p
          ON p.user_id = u.id
        WHERE u.deleted_at IS NULL
          AND u.account_status = 'ACTIVE'::"AccountStatus"
          AND u.onboarding_completed = TRUE
          AND u.id <> ${userId}::uuid

          AND NOT EXISTS (
            SELECT 1
            FROM swipes s
            WHERE s."swiperId" = ${userId}::uuid
              AND s."targetUserId" = u.id
          )

          AND u.gender::text = ANY(
            ARRAY[
              ${Prisma.join(genderFilter)}
            ]::text[]
          )
      ) AS gender_matched,

      (
        SELECT COUNT(*)::int
        FROM users u
        JOIN user_profiles p
          ON p.user_id = u.id
        WHERE ${matchConditions}
      ) AS eligible_candidates;
  `;

  console.log(
    "[FEED CANDIDATE DEBUG]",
    debugCandidates[0],
  );

  console.log("[FEED PREFERENCES DEBUG]", {
    myGender,
    myInterest,
    myOrientation,
    genderFilter,
    interestedInFilter,
    orientationGenderOptions,
    shouldApplyOnboardingOrientation,
    isVipDiscoveryPool,
    fallbackUserFilters,
    fallbackProfileFilters,
  });
}


// ========================================================
// DEBUG INDIVIDUAL MATCH CONDITIONS
// ========================================================

if (shouldRetainLastProfile) {
  const candidateDebug = await prisma.$queryRaw<
    {
      id: string;
      gender: string;
      interested_in: string | null;
      orientation: string | null;
      package_allowed: boolean;
      interest_matched: boolean;
      orientation_matched: boolean;
      has_conversation: boolean;
      is_blocked: boolean;
    }[]
  >`
    SELECT
      u.id,

      u.gender::text AS gender,

      p.interested_in::text AS interested_in,

      u.gender_option::text AS orientation,

      -- PACKAGE CHECK
      (
        CASE
          WHEN ${isVipDiscoveryPool}::boolean THEN
            EXISTS (
              SELECT 1
              FROM user_packages up
              INNER JOIN package pkg
                ON pkg.id = up."packageId"
              WHERE up.user_id = u.id
                AND up.status = 'ACTIVE'::"PackageStatus"
                AND up."startDate" <= ${now}
                AND (
                  up."endDate" IS NULL
                  OR up."endDate" > ${now}
                )
                AND pkg.name IN (
                  'VIP'::"PackageType",
                  'VIP_ELITE'::"PackageType"
                )
            )
          ELSE
            NOT EXISTS (
              SELECT 1
              FROM user_packages up
              INNER JOIN package pkg
                ON pkg.id = up."packageId"
              WHERE up.user_id = u.id
                AND up.status = 'ACTIVE'::"PackageStatus"
                AND up."startDate" <= ${now}
                AND (
                  up."endDate" IS NULL
                  OR up."endDate" > ${now}
                )
                AND pkg.name IN (
                  'VIP'::"PackageType",
                  'VIP_ELITE'::"PackageType"
                )
            )
        END
      ) AS package_allowed,

      -- INTEREST CHECK
      COALESCE(
        p.interested_in::text = ANY(
          ARRAY[
            ${Prisma.join(interestedInFilter)}
          ]::text[]
        ),
        FALSE
      ) AS interest_matched,

      -- ORIENTATION CHECK
      ${
        shouldApplyOnboardingOrientation &&
        orientationGenderOptions.length > 0
          ? Prisma.sql`
            COALESCE(
              u.gender_option::text = ANY(
                ARRAY[
                  ${Prisma.join(orientationGenderOptions)}
                ]::text[]
              ),
              FALSE
            )
          `
          : Prisma.sql`TRUE`
      } AS orientation_matched,

      -- CONVERSATION CHECK
      EXISTS (
        SELECT 1
        FROM "ConversationParticipant" cp_me

        INNER JOIN "ConversationParticipant" cp_other
          ON cp_other."conversationId" =
             cp_me."conversationId"

        WHERE cp_me."userId" = ${userId}::uuid
          AND cp_other."userId" = u.id
      ) AS has_conversation,

      -- BLOCK CHECK
      EXISTS (
        SELECT 1
        FROM "UserBlock" b
        WHERE (
          b."blockerId"::uuid = ${userId}::uuid
          AND b."blockedId"::uuid = u.id
        )
        OR (
          b."blockedId"::uuid = ${userId}::uuid
          AND b."blockerId"::uuid = u.id
        )
      ) AS is_blocked

    FROM users u

    INNER JOIN user_profiles p
      ON p.user_id = u.id

    WHERE u.deleted_at IS NULL

      AND u.account_status = 'ACTIVE'::"AccountStatus"

      AND u.onboarding_completed = TRUE

      AND u.id <> ${userId}::uuid

      AND u.gender::text = ANY(
        ARRAY[
          ${Prisma.join(genderFilter)}
        ]::text[]
      )

      AND NOT EXISTS (
        SELECT 1
        FROM swipes s
        WHERE s."swiperId" = ${userId}::uuid
          AND s."targetUserId" = u.id
      );
  `;

  // ======================================================
  // INDIVIDUAL FILTER RESULTS
  // ======================================================

  console.table(candidateDebug);

  // ======================================================
  // FILTER SUMMARY
  // ======================================================

  console.log("[FEED FILTER SUMMARY]", {
    totalCandidates: candidateDebug.length,

    packageRejected: candidateDebug.filter(
      (user) => !user.package_allowed,
    ).length,

    interestRejected: candidateDebug.filter(
      (user) => !user.interest_matched,
    ).length,

    orientationRejected: candidateDebug.filter(
      (user) => !user.orientation_matched,
    ).length,

    conversationRejected: candidateDebug.filter(
      (user) => user.has_conversation,
    ).length,

    blockedRejected: candidateDebug.filter(
      (user) => user.is_blocked,
    ).length,

    fullyEligible: candidateDebug.filter(
      (user) =>
        user.package_allowed &&
        user.interest_matched &&
        user.orientation_matched &&
        !user.has_conversation &&
        !user.is_blocked,
    ).length,
  });
}
  // ========================================================
  // REUSABLE SELECT
  // ========================================================

  const userSelect: Prisma.UserSelect = {
    id: true,
    full_name: true,
    birth_date: true,
    height: true,
    trust_score: true,
    created_at: true,
    last_active_at: true,
    activity_status: true,
    active_days_7: true,
    show_activity: true,
    profile: {
      select: {
        city: true,

        state: true,

        country: true,

        area: true,

        latitude: true,

        longitude: true,
      },
    },

    eduWork: {
      select: {
        professionId: true,

        profession: {
          select: {
            id: true,

            name: true,
          },
        },
      },
    },

    photos: {
      select: {
        id: true,

        media_url: true,

        media_type: true,

        order: true,

        is_primary: true,
      },

      orderBy: {
        order: "asc" as const,
      },

      take: 1,
    },
    intention: {
      select: {
        id: true,
        option: true,
        optDescription: true,
      },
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
              gt: now,
            },
          },
        ],
      },

      select: {
        id: true,
        startDate: true,
        endDate: true,

        package: {
          select: {
            id: true,
            name: true,
          },
        },
      },

      orderBy: {
        startDate: "desc" as const,
      },

      take: 1,
    },
  };

  // ========================================================
  // RETAIN LAST SWIPED PROFILE
  // ========================================================

  const retainedProfile =
    shouldRetainLastProfile && lastSwipedProfileId
      ? await prisma.user.findFirst({
          where: {
            id: lastSwipedProfileId,

            account_status: "ACTIVE",

            deleted_at: null,

            onboarding_completed: true,
          },

          select: userSelect,
        })
      : null;

  // ========================================================
  // CHECK RETAINED PROFILE BLOCK STATUS
  // ========================================================

  let canDisplayRetainedProfile = !!retainedProfile;

  if (retainedProfile) {
    const blockedUsers = await prisma.$queryRaw<{ blocked: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM "UserBlock" b
      WHERE
        (
          b."blockerId"::uuid = ${userId}::uuid
          AND
          b."blockedId"::uuid = ${retainedProfile.id}::uuid
        )
        OR
        (
          b."blockedId"::uuid = ${userId}::uuid
          AND
          b."blockerId"::uuid = ${retainedProfile.id}::uuid
        )
    ) AS blocked
  `;

    canDisplayRetainedProfile = !blockedUsers[0]?.blocked;
  }

  // ========================================================
  // PAGINATION VARIABLES
  // ========================================================

  const batchSize = Math.max(Math.ceil(pageLimit * OVERFETCH), 30);

  const collected: any[] = [];

  const meterById = new Map<string, number>();

  let nextCursor: string | null = null;

  let filledCursor: Cursor | null = null;

  let locationFallbackUsed = decodedCursor?.mode === "FALLBACK";

  // ========================================================
  // NORMAL LOCATION SEARCH
  // ========================================================

  /**
   * If cursor says FALLBACK,
   * DON'T retry location.
   *
   * We already know frontend
   * is paging through fallback
   * results.
   */

  const shouldRunNormalLocationSearch = decodedCursor?.mode !== "FALLBACK";

  if (shouldRunNormalLocationSearch) {
    let cursorState: Cursor | null = decodedCursor;

    // ======================================================
    // CASE 1:
    // MANUAL LOCATION → LOCATION MASTER → POSTGIS
    // ======================================================

    if (hasManualLocationFilter && manualLocation) {
      // ------------------------------------------------------
      // SEARCH POINT
      // ------------------------------------------------------

      const searchPoint = Prisma.sql`
      ST_SetSRID(
        ST_MakePoint(
          ${manualLocation.longitude},
          ${manualLocation.latitude}
        ),
        4326
      )::geography
    `;

      // ------------------------------------------------------
      // SEARCH
      // ------------------------------------------------------

      for (
        let round = 0;
        round < MAX_ROUNDS && collected.length < pageLimit;
        round++
      ) {
        const candidateStart = performance.now();

        const rows = await prisma.$queryRaw<
          {
            id: string;
            sort_val: number;
          }[]
        >`
        SELECT
          u.id,

          (
            p.location::geography
            <-> ${searchPoint}
          )::float8 AS sort_val

        FROM users u

        JOIN user_profiles p
          ON p.user_id = u.id

        WHERE
          ${matchConditions}

          AND p.location IS NOT NULL

          AND ST_DWithin(
            p.location::geography,
            ${searchPoint},
            ${distanceKm * 1000}
          )

          ${
            cursorState
              ? Prisma.sql`
                  AND (
                    (
                      p.location::geography
                      <-> ${searchPoint}
                    ) > ${cursorState.k}

                    OR (
                      (
                        p.location::geography
                        <-> ${searchPoint}
                      ) = ${cursorState.k}

                      AND u.id >
                        ${cursorState.id}::uuid
                    )
                  )
                `
              : Prisma.empty
          }

        ORDER BY
          p.location::geography
            <-> ${searchPoint} ASC,

          u.id ASC

        LIMIT ${batchSize};
      `;

        if (rows.length === 0) {
          break;
        }

        // ----------------------------------------------------
        // SAVE DISTANCE
        // ----------------------------------------------------

        for (const row of rows) {
          meterById.set(row.id, Number(row.sort_val));
        }

        const idOrder = rows.map((row) => row.id);

        // ----------------------------------------------------
        // HYDRATE USERS
        // ----------------------------------------------------

        const hydrateStart = performance.now();

        const hydrated = await prisma.user.findMany({
          where: {
            id: {
              in: idOrder,
            },

            account_status: "ACTIVE",

            deleted_at: null,

            /*
             * IMPORTANT
             *
             * Use fallback filters here.
             *
             * These contain all selected
             * filters EXCEPT:
             *
             * location
             * distanceKm
             *
             * Therefore city/state/country
             * are NOT compared against
             * candidate profiles.
             */
            ...fallbackUserFilters,

            ...(Object.keys(fallbackProfileFilters).length > 0
              ? {
                  profile: {
                    is: fallbackProfileFilters,
                  },
                }
              : {}),
          },

          select: userSelect,
        });

        // ----------------------------------------------------
        // PRESERVE SQL DISTANCE ORDER
        // ----------------------------------------------------

        const byId = new Map(hydrated.map((user) => [user.id, user]));

        let pageFilled = false;

        for (const row of rows) {
          const user = byId.get(row.id);

          if (!user) {
            continue;
          }

          collected.push(user);

          if (collected.length === pageLimit) {
            filledCursor = {
              k: Number(row.sort_val),

              id: row.id,

              mode: "LOCATION",
            };

            pageFilled = true;

            break;
          }
        }

        if (pageFilled) {
          break;
        }

        // ----------------------------------------------------
        // NEXT SQL BATCH
        // ----------------------------------------------------

        const tail = rows[rows.length - 1];

        cursorState = {
          k: Number(tail.sort_val),

          id: tail.id,

          mode: "LOCATION",
        };

        if (rows.length < batchSize) {
          break;
        }
      }
    }

    // ======================================================
    // CASE 2:
    // DISTANCE / LAT / LNG
    // ======================================================
    else if (validCurrentUserCoordinates) {
      const me = Prisma.sql`
            ST_SetSRID(
              ST_MakePoint(
                ${myLongitude},
                ${myLatitude}
              ),
              4326
            )::geography
          `;

      for (
        let round = 0;
        round < MAX_ROUNDS && collected.length < pageLimit;
        round++
      ) {
        const candidateStart = performance.now();

        const rows = await prisma.$queryRaw<
          {
            id: string;
            sort_val: number;
          }[]
        >`
              SELECT
                u.id,

                (
                  p.location::geography
                  <-> ${me}
                )::float8
                  AS sort_val

              FROM users u

              JOIN user_profiles p
                ON p.user_id = u.id

              WHERE
                ${matchConditions}

                AND p.location
                  IS NOT NULL

                AND ST_DWithin(
                  p.location::geography,
                  ${me},
                  ${distanceKm * 1000}
                )

                ${
                  cursorState
                    ? Prisma.sql`
                        AND (
                          (
                            p.location::geography
                            <-> ${me}
                          ) > ${cursorState.k}

                          OR (
                            (
                              p.location::geography
                              <-> ${me}
                            ) = ${cursorState.k}

                            AND u.id >
                              ${cursorState.id}::uuid
                          )
                        )
                      `
                    : Prisma.empty
                }

              ORDER BY
                p.location::geography
                  <-> ${me} ASC,

                u.id ASC

              LIMIT ${batchSize};
            `;

        if (rows.length === 0) {
          break;
        }

        for (const row of rows) {
          meterById.set(row.id, Number(row.sort_val));
        }

        const idOrder = rows.map((row) => row.id);

        const hydrateStart = performance.now();

        const hydrated = await prisma.user.findMany({
          where: {
            id: {
              in: idOrder,
            },
            account_status: "ACTIVE",
            deleted_at: null,
            ...fallbackUserFilters,

            ...(Object.keys(fallbackProfileFilters).length > 0
              ? {
                  profile: {
                    is: fallbackProfileFilters,
                  },
                }
              : {}),
          },

          select: userSelect,
        });

        const byId = new Map(hydrated.map((user) => [user.id, user]));

        let pageFilled = false;

        for (const row of rows) {
          const user = byId.get(row.id);

          if (!user) {
            continue;
          }

          collected.push(user);

          if (collected.length === pageLimit) {
            filledCursor = {
              k: Number(row.sort_val),

              id: row.id,

              mode: "LOCATION",
            };

            pageFilled = true;

            break;
          }
        }

        if (pageFilled) {
          break;
        }

        const tail = rows[rows.length - 1];

        cursorState = {
          k: Number(tail.sort_val),

          id: tail.id,

          mode: "LOCATION",
        };

        if (rows.length < batchSize) {
          break;
        }
      }
    } else {
      /**
       * Current user has no
       * latitude / longitude.
       *
       * Don't query (0,0).
       *
       * Directly go to fallback.
       */
    }
  }

  // ========================================================
  // LOCATION FALLBACK
  // ========================================================

  /**
   * Run fallback when:
   *
   * 1. manual location returned 0
   *
   * OR
   *
   * 2. distance returned 0
   *
   * OR
   *
   * 3. current user has no lat/lng
   *
   * OR
   *
   * 4. previous cursor was already
   *    in FALLBACK mode.
   */

  if (collected.length === 0 && !hasManualLocationFilter) {
    locationFallbackUsed = true;

    /**
     * If we already returned
     * fallback page 1,
     * page 2 should continue
     * using its fallback cursor.
     *
     * Otherwise fallback starts
     * fresh.
     */

    let fallbackCursorState: Cursor | null =
      decodedCursor?.mode === "FALLBACK" ? decodedCursor : null;

    // clear distance because
    // fallback users may not have it
    meterById.clear();

    for (
      let round = 0;
      round < MAX_ROUNDS && collected.length < pageLimit;
      round++
    ) {
      const candidateStart = performance.now();

      /**
       * IMPORTANT:
       *
       * NO:
       *
       * ST_DWithin()
       *
       * NO:
       *
       * city/state/country
       *
       * Only base compatibility
       * conditions here.
       */

      const rows = await prisma.$queryRaw<
        {
          id: string;
          sort_val: number;
        }[]
      >`
            SELECT
              u.id,

              (
                EXTRACT(
                  EPOCH FROM u.created_at
                ) * 1000
              )::float8
                AS sort_val

            FROM users u

            JOIN user_profiles p
              ON p.user_id = u.id

            WHERE
              ${matchConditions}

              ${
                fallbackCursorState
                  ? Prisma.sql`
                      AND (
                        (
                          EXTRACT(
                            EPOCH FROM u.created_at
                          ) * 1000
                        ) < ${fallbackCursorState.k}

                        OR (
                          (
                            EXTRACT(
                              EPOCH FROM u.created_at
                            ) * 1000
                          ) = ${fallbackCursorState.k}

                          AND u.id <
                            ${fallbackCursorState.id}::uuid
                        )
                      )
                    `
                  : Prisma.empty
              }

            ORDER BY
              sort_val DESC,
              u.id DESC

            LIMIT ${batchSize};
          `;

      if (rows.length === 0) {
        break;
      }

      const idOrder = rows.map((row) => row.id);

      const hydrateStart = performance.now();

      /**
       * Here we're using:
       *
       * fallbackUserFilters
       * +
       * fallbackProfileFilters
       *
       * Therefore location is gone,
       * but every other filter stays.
       */

      const hydrated = await prisma.user.findMany({
        where: {
          id: {
            in: idOrder,
          },
          account_status: "ACTIVE",
          deleted_at: null,
          ...fallbackUserFilters,

          ...(Object.keys(fallbackProfileFilters).length > 0
            ? {
                profile: {
                  is: fallbackProfileFilters,
                },
              }
            : {}),
        },

        select: userSelect,
      });

      const byId = new Map(hydrated.map((user) => [user.id, user]));

      let pageFilled = false;

      for (const row of rows) {
        const user = byId.get(row.id);

        if (!user) {
          continue;
        }

        collected.push(user);

        if (collected.length === pageLimit) {
          filledCursor = {
            k: Number(row.sort_val),

            id: row.id,

            mode: "FALLBACK",
          };

          pageFilled = true;

          break;
        }
      }

      if (pageFilled) {
        break;
      }

      const tail = rows[rows.length - 1];

      fallbackCursorState = {
        k: Number(tail.sort_val),

        id: tail.id,

        mode: "FALLBACK",
      };

      if (rows.length < batchSize) {
        break;
      }
    }
  }

  // ========================================================
  // PAGE
  // ========================================================

  // ========================================================
  // PAGE
  // ========================================================

  const page = collected.slice(0, pageLimit);

  // ========================================================
  // RETAINED PROFILE FOR ENRICHMENT
  // ========================================================

  const retainedUser =
    retainedProfile && canDisplayRetainedProfile ? retainedProfile : null;

  // ========================================================
  // COMBINE NORMAL AND RETAINED PROFILES
  // ========================================================

  const profilesToEnrich = [
    ...page,

    ...(retainedUser && !page.some((user) => user.id === retainedUser.id)
      ? [retainedUser]
      : []),
  ];
  // ========================================================
  // ENSURE DISTANCE FOR FINAL PAGE USERS
  // ========================================================

  if (
    validCurrentUserCoordinates &&
    myLatitude !== null &&
    myLongitude !== null
  ) {
    for (const user of profilesToEnrich) {
      // Distance already calculated by PostGIS.
      if (meterById.has(user.id)) {
        continue;
      }

      const candidateLatitude =
        user.profile?.latitude !== null && user.profile?.latitude !== undefined
          ? Number(user.profile.latitude)
          : null;

      const candidateLongitude =
        user.profile?.longitude !== null &&
        user.profile?.longitude !== undefined
          ? Number(user.profile.longitude)
          : null;

      const validCandidateCoordinates =
        candidateLatitude !== null &&
        candidateLongitude !== null &&
        Number.isFinite(candidateLatitude) &&
        Number.isFinite(candidateLongitude) &&
        candidateLatitude >= -90 &&
        candidateLatitude <= 90 &&
        candidateLongitude >= -180 &&
        candidateLongitude <= 180 &&
        !(candidateLatitude === 0 && candidateLongitude === 0);

      if (!validCandidateCoordinates) {
        continue;
      }

      // Haversine distance
      const R = 6371000; // Earth radius in meters

      const toRadians = (degree: number) => (degree * Math.PI) / 180;

      const lat1 = toRadians(myLatitude);

      const lat2 = toRadians(candidateLatitude);

      const deltaLat = toRadians(candidateLatitude - myLatitude);

      const deltaLng = toRadians(candidateLongitude - myLongitude);

      const a =
        Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
        Math.cos(lat1) *
          Math.cos(lat2) *
          Math.sin(deltaLng / 2) *
          Math.sin(deltaLng / 2);

      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

      const meters = R * c;

      meterById.set(user.id, meters);
    }
  }

  if (filledCursor) {
    nextCursor = encodeCursor(filledCursor);
  }

  // ========================================================
  // CANDIDATE IDS FOR BATCH ENRICHMENT
  // ========================================================

  const candidateIds = [...new Set(profilesToEnrich.map((user) => user.id))];
  // ========================================================
  // BOOSTS
  // ========================================================

  const boostStart = performance.now();

  const activeBoostUsages = await prisma.boostUsage.findMany({
    where: {
      user_id: {
        in: candidateIds,
      },
      is_active: true,
      status: "ACTIVE",
      started_at: {
        lte: now,
      },

      expected_end_at: {
        gt: now,
      },
    },

    select: {
      id: true,
      user_id: true,
      boost_id: true,
      boost_type: true,
      duration: true,
      started_at: true,
      expected_end_at: true,

      boost: {
        select: {
          id: true,
          name: true,
          title: true,
          boostDuration: true,
          visibilityMultiplier: true,
        },
      },
    },

    orderBy: {
      started_at: "desc",
    },
  });

  // ========================================================
  // CREATE ACTIVE BOOST MAP
  // ========================================================

  const activeBoostMap = new Map<string, (typeof activeBoostUsages)[number]>();

  for (const usage of activeBoostUsages) {
    // If somehow multiple ACTIVE usages exist,
    // keep latest one because query is ordered DESC.
    if (!activeBoostMap.has(usage.user_id)) {
      activeBoostMap.set(usage.user_id, usage);
    }
  }

  const boostedUserIds = new Set(activeBoostMap.keys());

  // ========================================================
  // PRESENCE
  // ========================================================

  const presenceStart = performance.now();

  const presenceMap = candidateIds.length
    ? await getUsersPresence(candidateIds)
    : ({} as Awaited<ReturnType<typeof getUsersPresence>>);
  // ========================================================
  // COMPATIBILITY SCORE
  // ========================================================

  // const compatibilityStart = performance.now();

  // const compatibilityScores = await prisma.userCompatibility.findMany({
  //   where: {
  //     userId,

  //     targetUserId: {
  //       in: candidateIds,
  //     },
  //   },

  //   select: {
  //     targetUserId: true,

  //     score: true,

  //     percentage: true,
  //   },
  // });

  // const compatibilityMap = new Map(
  //   compatibilityScores.map((compatibility) => [
  //     compatibility.targetUserId,
  //     compatibility,
  //   ]),
  // );
  // ========================================================
  // DYNAMIC MATCH SCORE - REDIS + BATCH PRISMA
  // ========================================================

  const matchScoreStart = performance.now();

  const compatibilityMap = candidateIds.length
    ? await getMatchScoresForUsers(userId, candidateIds)
    : new Map();
  // ========================================================
  // ENRICH USERS
  // ========================================================

  const nowMs = Date.now();

  const boostWindow = NEW_USER_BOOST_HOURS * 60 * 60 * 1000;

  const enrichedProfiles = profilesToEnrich.map((user) => {
    const presence = presenceMap[user.id];

    const meters = meterById.get(user.id);

    const compat = compatibilityMap.get(user.id);

    const canShowActivity =
      currentUser.show_activity === true && user.show_activity === true;

    const activityTag =
      canShowActivity && user.activity_status
        ? ACTIVITY_TAGS[user.activity_status as ActivityStatus]
        : null;

    const activity: FeedActivity = activityTag
      ? `${activityTag.icon} ${activityTag.label}`
      : null;

    const matchScore = compat?.percentage ?? 0;

    const compatibilityScore = compat?.score ?? 0;

    // ====================================================
    // ACTIVE BOOST INFORMATION
    // ====================================================

    const activeBoost = activeBoostMap.get(user.id);

    const isBoosted = !!activeBoost;

    const boostType =
      activeBoost?.boost_type ?? activeBoost?.boost?.name ?? null;

    const boostEndsAt = activeBoost?.expected_end_at ?? null;

    const boostStartedAt = activeBoost?.started_at ?? null;

    const boostDuration =
      activeBoost?.duration ?? activeBoost?.boost?.boostDuration ?? null;

    const visibilityMultiplier = activeBoost?.boost?.visibilityMultiplier ?? 1;

    return {
      id: user.id,

      full_name: user.full_name,

      birth_date: formatBirthDate(user.birth_date),

      age: calculateAge(user.birth_date),

      height: user.height,

      created_at: user.created_at,

      last_active_at: user.last_active_at,

      profile: {
        city: user.profile?.city || null,

        state: user.profile?.state || null,

        country: user.profile?.country || null,

        area: user.profile?.area ?? null,

        latitude: user.profile?.latitude || null,

        longitude: user.profile?.longitude || null,
      },

      eduWork: {
        professionId: user.eduWork?.professionId || null,

        profession: user.eduWork?.profession || null,
      },

      photos: user.photos || [],

      matchScore,

      /**
       * Distance is available
       * only when actual
       * distance mode was used.
       *
       * For:
       *
       * manual city mode
       * fallback mode
       *
       * distance is null.
       */

      distanceKm:
        meters != null ? Math.round((meters / 1000) * 100) / 100 : null,

      trust: user.trust_score ?? 0,
      activity,
      lookingFor: user.intention
        ? {
            id: user.intention.id,
            option: user.intention.option,
            optDescription: user.intention.optDescription,
          }
        : null,

      package: user.userPackages?.[0]
        ? {
            id: user.userPackages[0].package.id,
            name: user.userPackages[0].package.name,
            startDate: user.userPackages[0].startDate,
            endDate: user.userPackages[0].endDate,
          }
        : {
            id: null,
            name: "FREE",
            startDate: null,
            endDate: null,
          },

      isOnline: presence?.isOnline || false,
      lastActiveAt: presence?.lastActiveAt || null,
      lastSeen: formatLastSeen(presence?.lastActiveAt),

      // ================================================
      // DYNAMIC BOOST DATA
      // ================================================

      isBoosted,
      boost: isBoosted
        ? {
            usageId: activeBoost!.id,
            type: boostType,
            title: activeBoost!.boost?.title ?? null,
            durationMinutes: boostDuration,
            visibilityMultiplier,
            startedAt: boostStartedAt,
            endsAt: boostEndsAt,
          }
        : null,
    };
  });

  // ========================================================
  // SEPARATE RETAINED PROFILE FROM NORMAL FEED
  // ========================================================

  const enrichedRetainedProfile = retainedUser
    ? (enrichedProfiles.find((user) => user.id === retainedUser.id) ?? null)
    : null;

  // ========================================================
  // LAST SWIPED PROFILE - COMPLETE DETAILS
  // ========================================================

  const lastProfile = enrichedRetainedProfile
    ? {
        ...enrichedRetainedProfile,

        displayOnly: true,

        alreadySwiped: true,

        canSwipe: false,

        locked: false,
      }
    : null;

  // ========================================================
  // NORMAL FEED PROFILES
  // ========================================================

  const pageUserIds = new Set(page.map((user) => user.id));

  const enriched = enrichedProfiles.filter(
    (user) => pageUserIds.has(user.id) && user.id !== retainedUser?.id,
  );

  // ========================================================
  // SORT RETURNED PAGE
  // ========================================================

  const sortedUsers = enriched.sort((a, b) => {
    const aActivity = a.lastActiveAt?.getTime() || 0;
    const bActivity = b.lastActiveAt?.getTime() || 0;
    const aCreated = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bCreated = b.created_at ? new Date(b.created_at).getTime() : 0;
    const aIsNew = nowMs - aCreated < boostWindow;
    const bIsNew = nowMs - bCreated < boostWindow;

    // 1. BOOSTED FIRST
    if (a.isBoosted !== b.isBoosted) {
      return a.isBoosted ? -1 : 1;
    }

    // 2. NEW USERS
    if (aIsNew !== bIsNew) {
      return aIsNew ? -1 : 1;
    }

    // 3. MATCH SCORE
    if (a.matchScore !== b.matchScore) {
      return b.matchScore - a.matchScore;
    }

    // 4. ACTIVE USERS
    return bActivity - aActivity;
  });

  // ========================================================
  // DAILY FEED ACCESS
  // ========================================================

  let visibleUsers = sortedUsers;

  let lockedUsers: typeof sortedUsers = [];

  // All packages follow their configured daily limit
  visibleUsers = sortedUsers.slice(0, remainingToday);

  // Locked profiles only for FREE users
  if (isFreeUser) {
    lockedUsers = sortedUsers.slice(remainingToday);
  }

  // ========================================================
  // LOCKED COUNT
  // ========================================================

  const lockedCount = isFreeUser
    ? Math.min(lockedUsers.length, FREE_LOCKED_PROFILE_COUNT)
    : 0;

  // ========================================================
  // LOCKED PREVIEWS
  // ========================================================

  const lockedPreviews = isFreeUser
    ? lockedUsers.slice(0, LOCKED_PREVIEW_COUNT).map((user) => ({
        displayName: maskName(user.full_name),

        age: maskAge(user.age),

        /**
         * Replace this with actual
         * verification logic later.
         */
        verification: null,

        matchScore: user.matchScore,

        trustScore: user.trust,

        locked: true,
      }))
    : [];

  // ========================================================
  // NEXT LOCKED PROFILE - COMPLETE DETAILS
  // ========================================================

  const nextLockedUser =
    isFreeUser && lockedUsers.length > 0 ? lockedUsers[0] : null;

  const nextLockedProfile = nextLockedUser
    ? {
        ...nextLockedUser,

        displayOnly: true,

        alreadySwiped: false,

        canSwipe: false,

        locked: true,
      }
    : null;

    // ========================================================
// LAST ALLOWED PROFILE CHECK
// ========================================================

const isLastAllowedProfile =
  isFreeUser &&
  remainingToday === 1 &&
  visibleUsers.length === 1;

  // ========================================================
  // DAILY LIMIT BOUNDARY RESPONSE
  // ========================================================

const limitBoundary = {
  enabled: shouldRetainLastProfile,

  isLastAllowedProfile,

  lastProfile,

  nextProfile: nextLockedProfile,

  returnToLastProfile:
    shouldRetainLastProfile && !!lastProfile,

  showUpgradeOnSwipe:
    isLastAllowedProfile || shouldRetainLastProfile,
};

  // ========================================================
  // DAILY LIMIT BOUNDARY DEBUG
  // ========================================================

  console.log("[FEED DAILY LIMIT]", {
    plan: activePackageName,

    dailyProfileLimit,

    seenToday,

    remainingToday,

    isDailyLimitReached,

    shouldRetainLastProfile,
  });

  console.log("[FEED CANDIDATES]", {
    collectedCount: collected.length,

    pageCount: page.length,

    enrichedCount: enriched.length,

    visibleCount: visibleUsers.length,

    lockedCount,

    locationFallbackUsed,

    hasManualLocationFilter,

    isVipDiscoveryPool,
  });

  console.log("[FEED LIMIT BOUNDARY]", {
    lastProfileId: lastProfile?.id ?? null,

    nextProfileId: nextLockedProfile?.id ?? null,

    returnToLastProfile: limitBoundary.returnToLastProfile,

    showUpgradeOnSwipe: limitBoundary.showUpgradeOnSwipe,
  });
  // ========================================================
  // FINAL DAILY LIMIT
  // ========================================================

  // ========================================================
  // FINAL DAILY LIMIT
  // ========================================================

  // Actual profiles swiped today
  const finalSeenToday = seenToday;

  // Actual remaining profiles based on package
  const finalRemainingToday = remainingToday;

  // ========================================================
  // TRACK BOOST IMPRESSIONS
  // ========================================================

  const boostedVisibleUsers = visibleUsers.filter(
    (feedUser) => feedUser.isBoosted && feedUser.id !== userId,
  );

  Promise.all(
    boostedVisibleUsers.map((feedUser) =>
      trackBoostEvent({
        targetUserId: feedUser.id,
        actorId: userId,
        type: "IMPRESSION", // see note below
      }),
    ),
  ).catch((error) => {
    console.error("Boost impression tracking error:", error);
  });

  // ========================================================
  // UPGRADE GATE
  // ========================================================

  const showUpgradeGate =
    isFreeUser && (lockedCount > 0 || isDailyLimitReached);

  // ========================================================
  // RESPONSE
  // ========================================================

  return {
    users: visibleUsers,

    nextCursor:
      isDailyLimitReached || remainingToday <= visibleUsers.length
        ? null
        : nextCursor,

    locationFallbackUsed,

    // ======================================================
    // DAILY LIMIT
    // ======================================================

    dailyLimit: {
      plan: activePackageName,

      limit: dailyProfileLimit,

      seen: finalSeenToday,

      remaining: finalRemainingToday,

      isLimitReached: isDailyLimitReached,

      resetAt: new Date(
        viewDate.getTime() + 24 * 60 * 60 * 1000 - 330 * 60 * 1000,
      ).toISOString(),
    },

    // ======================================================
    // DAILY LIMIT BOUNDARY
    // ======================================================

    limitBoundary,

    // ======================================================
    // UPGRADE GATE
    // ======================================================

    upgradeGate: {
      show: showUpgradeGate,

      lockedCount,

      title: showUpgradeGate
        ? isDailyLimitReached
          ? "You've reached your daily profile limit"
          : "Your best matches are just behind this"
        : null,

      subtitle: showUpgradeGate
        ? isDailyLimitReached
          ? "Upgrade your package to discover more profiles."
          : `${lockedCount} more profiles picked for you today — upgrade to unlock more.`
        : null,

      lockedProfiles: showUpgradeGate ? lockedPreviews : [],
    },
  };
};
// =====================================================
// HEIGHT CONVERSION (CM TO FEET)
// =====================================================

export const convertCmToFeet = (
  heightCm: number | null | undefined,
): string | null => {
  if (heightCm == null || !Number.isFinite(heightCm) || heightCm <= 0) {
    return null;
  }

  const totalInches = Math.round(heightCm / 2.54);

  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;

  return `${feet}'${inches}"`;
};

export const getFeedDetailsService = async (
  userId: string,
  currentUserId: string,
): Promise<UserFeedResponse | DeletedUserResponse> => {
  const CACHE_KEY = `feed:details:${userId}:${currentUserId}`;

  // =====================================================
  // 1. CHECK USER ACCOUNT STATUS FIRST
  // =====================================================

  const userStatus = await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      id: true,
      account_status: true,
      deleted_at: true,
      activity_status: true,
      show_activity: true,
    },
  });

  if (!userStatus) {
    throw new Error("User not found");
  }

  // =====================================================
  // 2. HANDLE DELETED USER
  // =====================================================

  const isDeleted =
    userStatus.account_status === "DELETED" || userStatus.deleted_at !== null;

  if (isDeleted) {
    // Remove old profile cache
    await redis.del(CACHE_KEY);

    return {
      isDeleted: true,
      message:
        "This account has been deleted and its profile is no longer available.",
    };
  }

  const currentUser = await prisma.user.findUnique({
    where: {
      id: currentUserId,
    },
    select: {
      show_activity: true,
    },
  });

  if (!currentUser) {
    throw new Error("Current user not found");
  }

  const canShowActivity =
    currentUser.show_activity === true && userStatus.show_activity === true;

  const activity: FeedActivity =
    canShowActivity && userStatus.activity_status
      ? `${ACTIVITY_TAGS[userStatus.activity_status].icon} ${ACTIVITY_TAGS[userStatus.activity_status].label}`
      : null;
  // =====================================================
  // 1. PREVENT SELF PROFILE VIEW
  // =====================================================

  const shouldTrackProfileView = userId !== currentUserId;

  // =====================================================
  // DYNAMIC MATCH SCORE - REDIS + BATCH PRISMA
  // =====================================================

  const matchScoreMap = await getMatchScoresForUsers(currentUserId, [userId]);

  const dynamicMatchScore = matchScoreMap.get(userId)?.percentage ?? 0;

  // =====================================================
  // 2. CHECK REDIS
  // =====================================================

  const cachedFeedDetails = await redis.get<UserFeedResponse>(CACHE_KEY);

  if (cachedFeedDetails) {
    if (shouldTrackProfileView) {
      await trackBoostEvent({
        targetUserId: userId,
        actorId: currentUserId,
        type: "PROFILE_VIEW",
      });
    }

    const {
      activity: _cachedActivity,
      replyTime: _oldReplyTime,
      ...cachedProfile
    } = cachedFeedDetails as UserFeedResponse & {
      replyTime?: string;
    };

    return {
      ...cachedProfile,
      matchScore: dynamicMatchScore,
      activity,
    } as UserFeedResponse;
  }

  // =====================================================
  // 3. GET PROFILE FROM DATABASE
  // =====================================================

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: {
        include: {
          religion: true,
          community: true,
          languages: {
            include: {
              language: true,
            },
          },
        },
      },
      bio: true,
      intention: true,
      about: true,
      eduWork: {
        include: {
          profession: true,
          employmentType: true,
          experience: true,
          ambition: true,
          salaryRange: true,
        },
      },
      familyProfile: {
        include: {
          familyStatus: true,
          familyType: true,
          fatherOccupation: true,
          fatherOrganisation: true,
          motherOccupation: true,
          motherOrganisation: true,
          familyHome: true,
          nativePlace: true,
          familyIncome: true,
          siblings: {
            include: {
              siblingType: true,
              occupation: true,
              marital: true,
            },
          },
        },
      },
      photos: {
        orderBy: {
          order: "asc",
        },
      },
      userPrompts: {
        include: {
          prompt: {
            include: {
              category: true,
            },
          },
        },
        orderBy: {
          displayOrder: "asc",
        },
      },
      answer: {
        include: {
          question: true,
          option: true,
        },
        orderBy: {
          question: {
            created_at: "asc",
          },
        },
      },
    },
  });

  if (!user) {
    throw new Error("User not found");
  }

  // 3. Transform data
  // =====================================================
  // TRANSFORM USER DATA
  // =====================================================

  // =====================================================
  // TRANSFORM USER DATA
  // =====================================================

  const transformedResponse = transformUserData(
    user,
    activity,
    dynamicMatchScore,
  );

  // Add heightInFeet immediately after height
  const { height, ...remainingFields } = transformedResponse;

  const response: UserFeedResponse = {
    ...transformedResponse,
    height,
    heightInFeet: convertCmToFeet(height),
    matchScore: dynamicMatchScore,
  };

  // Reorder fields to place heightInFeet after height
  const responseEntries = Object.entries(response);
  const heightIndex = responseEntries.findIndex(([key]) => key === "height");

  const orderedEntries = responseEntries.filter(
    ([key]) => key !== "heightInFeet",
  );

  orderedEntries.splice(heightIndex + 1, 0, [
    "heightInFeet",
    response.heightInFeet,
  ]);

  const orderedResponse = Object.fromEntries(
    orderedEntries,
  ) as unknown as UserFeedResponse;
  // 4. Save to Redis
  const { activity: _activity, ...cacheableProfile } = orderedResponse;

  await redis.set(CACHE_KEY, cacheableProfile, {
    ex: CACHE_TTL,
  });

  // =====================================================
  // 6. TRACK BOOST PROFILE VIEW
  // =====================================================

  if (shouldTrackProfileView) {
    await trackBoostEvent({
      targetUserId: userId,
      actorId: currentUserId,
      type: "PROFILE_VIEW",
    });
  }

  // =====================================================
  // 7. RETURN
  // =====================================================
  return orderedResponse;
};

// Helper function to transform user data
const transformUserData = (
  user: any,
  activity: FeedActivity,
  matchScore: number,
): UserFeedResponse => {
  // Extract lifestyle answers (screen = LIFESTYLE)
  const lifestyleAnswers = user.answer.filter(
    (a: any) => a.question.screen === "LIFESTYLE",
  );

  // Extract interests (screen = THINGS_U_LOVE)
  const interestAnswers = user.answer.filter(
    (a: any) => a.question.screen === "THINGS_U_LOVE",
  );

  // Extract networking (screen = NETWORKING)
  const networkingAnswers = user.answer.filter(
    (a: any) => a.question.screen === "NETWORKING_INTENT",
  );

  // Calculate age from birth_date
  const age = calculateAge(user.birth_date);

  // Get primary photo
  const primaryPhoto =
    user.photos.find((p: any) => p.is_primary) || user.photos[0];

  // Get mother tongue from languages
  const motherTongue = user.profile?.languages?.[0]?.language?.name || null;

  // Extract zodiac sign from birth_date
  const zodiac = user.about?.zodiac || null;
  const communicationStyle = user.about?.communicationStyle || null;
  const loveLanguage = user.about?.loveLanguage || null;

  return {
    userId: user.id,
    fullName: user.full_name,
    age: age,
    gender: user.gender,
    phone_number: user.phone_number,

    // Static values
    matchScore,
    trust: user.trust_score ?? 0,
    activity, // Basic Info
    bio: user.bio?.bio || null,
    lookingFor: user.intention?.option || null,
    lookingFor_subtitle: user.intention?.optDescription || null,
    religion: user.profile?.religion?.name || null,
    community: user.profile?.community?.name || null,
    motherTongue: motherTongue,
    height: user.height,
    heightInFeet: convertCmToFeet(user.height),
    city: user.profile?.city || null,
    state: user.profile?.state || null,
    country: user.profile?.country || null,
    area: user.profile?.area || null,
    zodiac: zodiac,

    // Communication & Love Language
    communicationStyle: communicationStyle,
    loveLanguage: loveLanguage,

    // Photos
    photos: user.photos.map((photo: any) => ({
      id: photo.id,
      url: photo.media_url,
      isPrimary: photo.is_primary,
      order: photo.order,
      mediaType: photo.media_type,
    })),

    // Prompts
    prompts: user.userPrompts.map((prompt: any) => ({
      id: prompt.id,
      question: prompt.prompt.question,
      answer: prompt.answer,
      category: prompt.prompt.category?.name || null,
      displayOrder: prompt.displayOrder,
    })),

    // Career
    career: {
      highestEducation: user.eduWork?.highestEdu || null,
      degree: user.eduWork?.degree || null,
      collegeName: user.eduWork?.collegeName || null,
      graduationYear: user.eduWork?.graduationYear || null,
      profession: user.eduWork?.profession?.name || null,
      companyName: user.eduWork?.companyName || null,
      employmentType: user.eduWork?.employmentType?.name || null,
      experience: user.eduWork?.experience?.title || null,
      ambition: user.eduWork?.ambition?.title || null,
      salaryRange: user.eduWork?.salaryRange?.title || null,
      bigDreams: user.eduWork?.bigDreams || null,
    },

    // Lifestyle
    lifestyle: lifestyleAnswers.map((answer: any) => ({
      question: answer.question.title,
      answer: answer.option.label,
      description: answer.description || null,
    })),

    // Interests
    interests: interestAnswers.map((answer: any) => ({
      question: answer.question.title,
      answer: answer.option.label,
      description: answer.description || null,
    })),

    networkingAnswers: networkingAnswers.map((answer: any) => ({
      question: answer.question.title,
      answer: answer.option.label,
      description: answer.description || null,
    })),

    // Family
    family: {
      familyStatus: user.familyProfile?.familyStatus?.value || null,
      familyType: user.familyProfile?.familyType?.value || null,
      fatherOccupation: user.familyProfile?.fatherOccupation?.value || null,
      fatherOrganisation: user.familyProfile?.fatherOrganisation?.value || null,
      motherOccupation: user.familyProfile?.motherOccupation?.value || null,
      motherOrganisation: user.familyProfile?.motherOrganisation?.value || null,
      familyHome: user.familyProfile?.familyHome?.value || null,
      nativePlace: user.familyProfile?.nativePlace?.value || null,
      familyIncome: user.familyProfile?.familyIncome?.title || null,
      siblings:
        user.familyProfile?.siblings?.map(
          (sibling: UserSiblingWithDetails) => ({
            relation: sibling.siblingType?.value || null,
            occupation: sibling.occupation?.value || null,
            marital: sibling.marital?.value || null,
          }),
        ) || [],
    },
  };
};
