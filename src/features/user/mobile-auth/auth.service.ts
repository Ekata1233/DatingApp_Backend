import https from "https";
import { createRefreshToken, getSessionExpiry, issueTokens } from "./token.service";
import { disconnectSession } from "../../../middleware/socketAuth.middleware";

import { prisma } from "../../../prisma/prismaClient";
import { generateReferralCode } from "../../../utils/referral";
import { getNextStep } from "../../../utils/onboardingFlows";
import { applyReferralReward, runReferralTransaction } from "../referral/referral.helper";
import type { Prisma } from "@prisma/client";

/* =========================================================
   ACCOUNT BLOCKED ERROR
========================================================= */

export class AccountBlockedError extends Error {
  readonly code = "ACCOUNT_BLOCKED";
  readonly account_status = "BLOCKED";

  constructor(
    public readonly blocked_reason: string | null,
    public readonly blocked_at: Date | null,
    public readonly report_count: number,
  ) {
    super(
      "Your account has been blocked due to a violation of our community guidelines.",
    );

    this.name = "AccountBlockedError";
  }
}

const HARDCODED_OTP = process.env.HARDCODED_OTP?.trim();

/* =========================================================
   CONFIG
========================================================= */

/**
 * Hardcoded OTP should only be available for development/testing.
 *
 * .env:
 *
 * ALLOW_HARDCODED_OTP=true
 * HARDCODED_OTP=123456
 *
 * Production:
 * ALLOW_HARDCODED_OTP=false
 */
const isHardcodedOtpAllowed = (): boolean => {
  return (
    // process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_HARDCODED_OTP === "true" &&
    /^\d{6}$/.test(HARDCODED_OTP || "")
  );
};

/* =========================================================
   PHONE NORMALIZATION
========================================================= */

/* =========================================================
   INTERNATIONAL PHONE NORMALIZATION
========================================================= */

const normalizePhoneNumber = (phoneNumber: string): string => {
  if (typeof phoneNumber !== "string" || !phoneNumber.trim()) {
    throw new Error("Phone number is required");
  }

  // Remove spaces, hyphens and brackets
  const cleanedPhone = phoneNumber.trim().replace(/[\s\-()]/g, "");

  // Require international format
  // + followed by 2 to 15 digits total
  // First digit cannot be zero
  if (!/^\+[1-9]\d{1,14}$/.test(cleanedPhone)) {
    throw new Error(
      "Invalid phone number. Include country code, e.g. +918776787656",
    );
  }

  return cleanedPhone;
};

/* =========================================================
   MSG91 SEND OTP
========================================================= */

export const sendOtp = async ({ phoneNumber }: { phoneNumber: string }) => {
  // =====================================
  // NORMALIZE INTERNATIONAL NUMBER
  // =====================================

  const formattedNumber = normalizePhoneNumber(phoneNumber);

  // MSG91 mobile format without +
  const mobile = formattedNumber.slice(1);

  // =====================================
  // CHECK EXISTING USER
  // =====================================

  const existingUser = await prisma.user.findFirst({
    where: {
      phone_number: formattedNumber,

      account_status: {
        not: "DELETED",
      },

      deleted_at: null,
    },

    select: {
      id: true,
      account_status: true,
    },
  });

  const userAlreadyRegister = !!existingUser;

  // =====================================
  // MSG91 CONFIG
  // =====================================

  const authKey = process.env.MSG91_AUTH_KEY;

  const templateId = process.env.MSG91_TEMPLATE_ID;

  if (!authKey) {
    throw new Error("MSG91 auth key is not configured");
  }

  if (!templateId) {
    throw new Error("MSG91 template ID is not configured");
  }

  // =====================================
  // SEND OTP
  // =====================================

  const otpResponse: any = await new Promise((resolve, reject) => {
    const options = {
      method: "POST",
      hostname: "control.msg91.com",
      path: "/api/v5/otp",

      headers: {
        authkey: authKey,
        "Content-Type": "application/json",
      },
    };

    const req = https.request(options, (res) => {
      let data = "";

      res.on("data", (chunk) => {
        data += chunk;
      });

      res.on("end", () => {
        try {
          const parsedData = JSON.parse(data);

          if (res.statusCode && res.statusCode >= 400) {
            return reject(
              new Error(parsedData?.message || "Failed to send OTP"),
            );
          }

          if (parsedData?.type !== "success") {
            return reject(
              new Error(parsedData?.message || "Failed to send OTP"),
            );
          }

          resolve(parsedData);
        } catch (error: any) {
          reject(new Error(error?.message || "Invalid MSG91 response"));
        }
      });
    });

    req.on("error", reject);

    req.setTimeout(15000, () => {
      req.destroy(new Error("OTP service request timed out"));
    });

    req.write(
      JSON.stringify({
        template_id: templateId,
        mobile,
        otp_length: 6,
        otp_expiry: 10,
      }),
    );

    req.end();
  });

  // =====================================
  // RESPONSE
  // =====================================

  return {
    ...otpResponse,

    phoneNumber: formattedNumber,

    user_already_register: userAlreadyRegister,
  };
};

// export const sendOtp = async ({
//   phoneNumber,
// }: {
//   phoneNumber: string;
// }) => {
//   // =====================================
//   // NORMALIZE INTERNATIONAL NUMBER
//   // =====================================

//   const formattedNumber = normalizePhoneNumber(phoneNumber);

//   // MSG91 mobile format without +
//   // const mobile = formattedNumber.slice(1);

//   // =====================================
//   // CHECK EXISTING USER
//   // =====================================

//   const existingUser = await prisma.user.findFirst({
//     where: {
//       phone_number: formattedNumber,

//       account_status: {
//         not: "DELETED",
//       },

//       deleted_at: null,
//     },

//     select: {
//       id: true,
//       account_status: true,
//     },
//   });

//   const userAlreadyRegister = !!existingUser;

//   // =====================================
//   // MSG91 CONFIG - TEMPORARILY DISABLED
//   // =====================================

//   /*
//   const authKey = process.env.MSG91_AUTH_KEY;

//   const templateId = process.env.MSG91_TEMPLATE_ID;

//   if (!authKey) {
//     throw new Error("MSG91 auth key is not configured");
//   }

//   if (!templateId) {
//     throw new Error("MSG91 template ID is not configured");
//   }
//   */

//   // =====================================
//   // SEND OTP - TEMPORARILY DISABLED
//   // =====================================

//   /*
//   const otpResponse: any = await new Promise((resolve, reject) => {
//     const options = {
//       method: "POST",
//       hostname: "control.msg91.com",
//       path: "/api/v5/otp",

//       headers: {
//         authkey: authKey,
//         "Content-Type": "application/json",
//       },
//     };

//     const req = https.request(options, (res) => {
//       let data = "";

//       res.on("data", (chunk) => {
//         data += chunk;
//       });

//       res.on("end", () => {
//         try {
//           const parsedData = JSON.parse(data);

//           if (res.statusCode && res.statusCode >= 400) {
//             return reject(
//               new Error(parsedData?.message || "Failed to send OTP"),
//             );
//           }

//           if (parsedData?.type !== "success") {
//             return reject(
//               new Error(parsedData?.message || "Failed to send OTP"),
//             );
//           }

//           resolve(parsedData);
//         } catch (error: any) {
//           reject(new Error(error?.message || "Invalid MSG91 response"));
//         }
//       });
//     });

//     req.on("error", reject);

//     req.setTimeout(15000, () => {
//       req.destroy(new Error("OTP service request timed out"));
//     });

//     req.write(
//       JSON.stringify({
//         template_id: templateId,
//         mobile,
//         otp_length: 6,
//         otp_expiry: 10,
//       }),
//     );

//     req.end();
//   });
//   */

//   // =====================================
//   // TEMPORARY MOCK OTP RESPONSE
//   // =====================================

//   if (process.env.ENABLE_MOCK_OTP !== "true") {
//     throw new Error("OTP service is temporarily disabled");
//   }

//   const otpResponse = {
//     type: "success",
//     message: "OTP request successful (Testing Mode)",
//   };

//   // =====================================
//   // RESPONSE
//   // =====================================

//   return {
//     ...otpResponse,

//     phoneNumber: formattedNumber,

//     user_already_register: userAlreadyRegister,
//   };
// };

/* =========================================================
   VERIFY OTP PARAMS
========================================================= */

interface VerifyOtpParams {
  supportsRefresh?: boolean;
  phoneNumber: string;
  otp: string;
  referralCode?: string;
}

export const verifyOtp = async ({
  supportsRefresh = false,
  phoneNumber,
  otp,
  referralCode,
}: VerifyOtpParams): Promise<any> => {
  // =====================================
  // VALIDATION
  // =====================================

  const formattedNumber = normalizePhoneNumber(phoneNumber);

  const enteredOtp = String(otp ?? "").trim();

  if (!/^\d{6}$/.test(enteredOtp)) {
    throw new Error("Invalid OTP. Enter a 6-digit OTP");
  }
  // =====================================================
  // DEVELOPMENT HARDCODED OTP VERIFICATION
  // =====================================================

  const hardcodedOtpAllowed = isHardcodedOtpAllowed();
console.log("[OTP DEBUG]", {
  nodeEnv: process.env.NODE_ENV,
  allowHardcodedOtp: process.env.ALLOW_HARDCODED_OTP,
  hardcodedOtpConfigured: !!HARDCODED_OTP,
  hardcodedOtpAllowed,
});
  if (hardcodedOtpAllowed && enteredOtp === HARDCODED_OTP) {

    return await handleVerifiedUser({
      supportsRefresh,
      phoneNumber: formattedNumber,
      referralCode,
    });
  }
  // =====================================
  // MSG91 CONFIG
  // =====================================

  const authKey = process.env.MSG91_AUTH_KEY;

  if (!authKey) {
    throw new Error("MSG91 auth key is not configured");
  }

  // =====================================
  // INTERNATIONAL MOBILE
  // =====================================

  const mobile = formattedNumber.slice(1);

  // =====================================
  // VERIFY OTP
  // =====================================

  const path =
    `/api/v5/otp/verify` +
    `?otp=${encodeURIComponent(enteredOtp)}` +
    `&mobile=${encodeURIComponent(mobile)}`;

  const options = {
    method: "GET",
    hostname: "control.msg91.com",
    path,

    headers: {
      authkey: authKey,
    },
  };

  const msg91Response: any = await new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      const chunks: Buffer[] = [];

      res.on("data", (chunk) => {
        chunks.push(chunk);
      });

      res.on("end", () => {
        try {
          const body = Buffer.concat(chunks).toString();

          const parsedData = JSON.parse(body);

          if (res.statusCode && res.statusCode >= 400) {
            return reject(
              new Error(parsedData?.message || "OTP verification failed"),
            );
          }

          if (parsedData?.type !== "success") {
            return reject(new Error(parsedData?.message || "Invalid OTP"));
          }

          resolve(parsedData);
        } catch (error: any) {
          reject(error);
        }
      });
    });

    req.on("error", reject);

    req.setTimeout(15000, () => {
      req.destroy(new Error("OTP verification timed out"));
    });

    req.end();
  });

  // =====================================
  // VERIFIED USER
  // =====================================

  const result = await handleVerifiedUser({
    supportsRefresh,
    phoneNumber: formattedNumber,
    referralCode,
  });

  return {
    ...result,
    phoneNumber: formattedNumber,
  };
};

// export const verifyOtp = async ({
//   phoneNumber,
//   otp,
//   referralCode,
// }: VerifyOtpParams): Promise<any> => {
//   // =====================================
//   // VALIDATION
//   // =====================================

//   const formattedNumber = normalizePhoneNumber(phoneNumber);

//   const enteredOtp = String(otp ?? "").trim();

//   if (!/^\d{6}$/.test(enteredOtp)) {
//     throw new Error("Invalid OTP. Enter a 6-digit OTP");
//   }

//   // =====================================
//   // DEVELOPMENT HARDCODED OTP VERIFICATION
//   // =====================================

//   const hardcodedOtpAllowed = isHardcodedOtpAllowed();

//   if (!hardcodedOtpAllowed) {
//     throw new Error("Hardcoded OTP verification is disabled");
//   }

//   if (enteredOtp !== HARDCODED_OTP) {
//     throw new Error("Invalid OTP");
//   }

//   // =====================================
//   // MSG91 CONFIG - TEMPORARILY DISABLED
//   // =====================================

//   /*
//   const authKey = process.env.MSG91_AUTH_KEY;

//   if (!authKey) {
//     throw new Error("MSG91 auth key is not configured");
//   }
//   */

//   // =====================================
//   // INTERNATIONAL MOBILE - DISABLED
//   // =====================================

//   /*
//   const mobile = formattedNumber.slice(1);
//   */

//   // =====================================
//   // MSG91 VERIFY OTP - TEMPORARILY DISABLED
//   // =====================================

//   /*
//   const path =
//     `/api/v5/otp/verify` +
//     `?otp=${encodeURIComponent(enteredOtp)}` +
//     `&mobile=${encodeURIComponent(mobile)}`;

//   const options = {
//     method: "GET",
//     hostname: "control.msg91.com",
//     path,

//     headers: {
//       authkey: authKey,
//     },
//   };

//   const msg91Response: any = await new Promise((resolve, reject) => {
//     const req = https.request(options, (res) => {
//       const chunks: Buffer[] = [];

//       res.on("data", (chunk) => {
//         chunks.push(chunk);
//       });

//       res.on("end", () => {
//         try {
//           const body = Buffer.concat(chunks).toString();

//           const parsedData = JSON.parse(body);

//           if (res.statusCode && res.statusCode >= 400) {
//             return reject(
//               new Error(parsedData?.message || "OTP verification failed"),
//             );
//           }

//           if (parsedData?.type !== "success") {
//             return reject(
//               new Error(parsedData?.message || "Invalid OTP")
//             );
//           }

//           resolve(parsedData);
//         } catch (error: any) {
//           reject(error);
//         }
//       });
//     });

//     req.on("error", reject);

//     req.setTimeout(15000, () => {
//       req.destroy(new Error("OTP verification timed out"));
//     });

//     req.end();
//   });
//   */

//   // =====================================
//   // VERIFIED USER
//   // =====================================

//   const result = await handleVerifiedUser({
//     phoneNumber: formattedNumber,
//     referralCode,
//   });

//   return {
//     ...result,
//     phoneNumber: formattedNumber,
//   };
// };
/* =========================================================
   USER SELECTION
========================================================= */

const userSelect = {
  id: true,
  full_name: true,
  phone_number: true,
  email: true,
  birth_date: true,
  gender: true,
  gender_option: true,
  onboarding_completed: true,
  onboarding_step: true,
  next_step: true,
  profile_completion: true,
  referralCode: true,
  created_at: true,

  account_status: true,
  paused_at: true,
  pause_reason: true,

  profile: {
    select: {
      country: true,
      state: true,
      city: true,
    },
  },
};

/* =========================================================
   AFTER OTP VERIFIED
========================================================= */

const handleVerifiedUser = async ({
  supportsRefresh,
  phoneNumber,
  referralCode,
}: {
  supportsRefresh: boolean;
  phoneNumber: string;
  referralCode?: string;
}) => {
  let isRegister = false;

  // =====================================================
  // FORMAT PHONE
  // =====================================================

  // =====================================================
  // INTERNATIONAL PHONE NUMBER
  // =====================================================

  const formattedNumber = normalizePhoneNumber(phoneNumber);

  // =====================================================
  // USER TRANSACTION
  // =====================================================

  const registerOrLogin = async (tx: Prisma.TransactionClient) => {
    // =================================================
    // FIND EXISTING USER
    // =================================================

    const existingUser = await tx.user.findFirst({
      where: {
        phone_number: formattedNumber,

        account_status: {
          not: "DELETED",
        },

        deleted_at: null,
      },
    });

    // =================================================
    // EXISTING USER
    // =================================================

   if (existingUser) {
  isRegister = false;

  // ===============================================
  // CHECK BLOCKED ACCOUNT
  // ===============================================

  if (existingUser.account_status === "BLOCKED") {
    throw new AccountBlockedError(
      existingUser.blocked_reason,
      existingUser.blocked_at,
      existingUser.report_count,
    );
  }

  // ===============================================
  // MARK PHONE VERIFIED
  // ===============================================

  await tx.user.update({
        where: {
          id: existingUser.id,
        },

        data: {
          is_phone_verified: true,
        },
      });

      // ===============================================
      // GET COMPLETE USER
      // ===============================================

      const userData = await tx.user.findUnique({
        where: {
          id: existingUser.id,
        },

        select: userSelect,
      });

      return userData;
    }

    // =================================================
    // NEW USER
    // =================================================

    isRegister = true;

    // =================================================
    // REFERRAL VALIDATION
    // =================================================

    let referrer: {
      id: string;
    } | null = null;

    if (referralCode) {
      const normalizedReferralCode = referralCode.trim().toUpperCase();

      referrer = await tx.user.findFirst({
        where: {
          referralCode: normalizedReferralCode,

          deleted_at: null,
        },

        select: {
          id: true,
        },
      });

      if (!referrer) {
        throw new Error("Invalid referral code.");
      }
    }

    // =================================================
    // GENERATE REFERRAL CODE
    // =================================================

    const myReferralCode = await generateReferralCode(tx);

    // =================================================
    // ONBOARDING
    // =================================================

    const onboardingStep = "VERIFY_PHONE";

    const nextStep = getNextStep(onboardingStep);

    // =================================================
    // CREATE USER
    // =================================================

    const newUser = await tx.user.create({
      data: {
        phone_number: formattedNumber,

        is_phone_verified: true,

        referralCode: myReferralCode,

        onboarding_step: onboardingStep,

        next_step: nextStep,

        onboarding_completed: false,
      },
    });

    // =================================================
    // INITIAL DATA
    // =================================================

    const now = new Date();

    const nextWeek = new Date(now);

    nextWeek.setDate(nextWeek.getDate() + 7);

    // =================================================
    // WALLET
    // =================================================

    await tx.wallet.create({
      data: {
        userId: newUser.id,
        balance: 0,
      },
    });

    // =================================================
    // DATE PLAN STATS
    // =================================================

    await tx.datePlanUserStats.create({
      data: {
        userId: newUser.id,

        totalDatePlan: 0,

        balance: 0,

        purchasedDataPlan: 0,

        weeklyLimit: 0,

        totalDetePlanUsed: 0,

        lastResetAt: now,

        nextResetAt: nextWeek,
      },
    });

    // =================================================
    // ROSE BALANCE
    // =================================================

    await tx.userRoseBalance.create({
      data: {
        userId: newUser.id,

        totalRoses: 0,

        freeRoses: 0,

        purchasedRoses: 0,

        weeklyLimit: 0,

        totalRosesSent: 0,

        lastResetAt: now,

        nextResetAt: nextWeek,
      },
    });

    // =================================================
    // COMPLIMENT BALANCE
    // =================================================

    await tx.userComplimentBalance.create({
      data: {
        userId: newUser.id,

        totalCompliments: 0,

        freeCompliments: 0,

        purchasedCompliments: 0,

        weeklyLimit: 0,

        totalComplimentsSent: 0,

        lastResetAt: now,

        nextResetAt: nextWeek,
      },
    });

    // =================================================
    // BOOST
    // =================================================

    // await tx.userBoost.create({
    //   data: {
    //     user_id:
    //       newUser.id,

    //     total_boosts:
    //       0,

    //     remaining_boosts:
    //       0,

    //     weeklyLimit:
    //       0,

    //     last_reset_at:
    //       now,

    //     next_reset_at:
    //       nextWeek,

    //     start_at:
    //       now,

    //     is_active:
    //       true,
    //   },
    // });

    // =================================================
    // REFERRAL
    // =================================================

    if (referralCode?.trim()) {
      await applyReferralReward(tx, newUser.id, referralCode);
    }

    // if (referrer) {
    //   // ===============================================
    //   // PREVENT SELF REFERRAL
    //   // ===============================================

    //   if (
    //     referrer.id ===
    //     newUser.id
    //   ) {
    //     throw new Error(
    //       "You cannot use your own referral code.",
    //     );
    //   }

    //   // ===============================================
    //   // CHECK ALREADY REFERRED
    //   // ===============================================

    //   const alreadyReferred =
    //     await tx.userReferral.findUnique(
    //       {
    //         where: {
    //           referredUserId:
    //             newUser.id,
    //         },
    //       },
    //     );

    //   if (
    //     alreadyReferred
    //   ) {
    //     throw new Error(
    //       "Referral code has already been applied.",
    //     );
    //   }

    //   // ===============================================
    //   // PREVENT REFERRAL LOOP
    //   // ===============================================

    //   const reverseReferral =
    //     await tx.userReferral.findFirst(
    //       {
    //         where: {
    //           referrerId:
    //             newUser.id,

    //           referredUserId:
    //             referrer.id,
    //         },
    //       },
    //     );

    //   if (
    //     reverseReferral
    //   ) {
    //     throw new Error(
    //       "Referral cannot be applied because you have already referred this user.",
    //     );
    //   }

    //   // ===============================================
    //   // CREATE REFERRAL
    //   // ===============================================

    //   await tx.userReferral.create({
    //     data: {
    //       referrerId:
    //         referrer.id,

    //       referredUserId:
    //         newUser.id,

    //       status:
    //         "PENDING",
    //     },
    //   });

    //   // ===============================================
    //   // UPDATE REFERRAL STATS
    //   // ===============================================

    //   await tx.userReferralStats.upsert(
    //     {
    //       where: {
    //         userId:
    //           referrer.id,
    //       },

    //       update: {
    //         totalInvites: {
    //           increment: 1,
    //         },

    //         pendingRewards: {
    //           increment: 1,
    //         },
    //       },

    //       create: {
    //         userId:
    //           referrer.id,

    //         totalInvites:
    //           1,

    //         pendingRewards:
    //           1,
    //       },
    //     },
    //   );
    // }

    // =================================================
    // GET COMPLETE NEW USER
    // =================================================

    const userData = await tx.user.findUnique({
      where: {
        id: newUser.id,
      },

      select: userSelect,
    });

    return userData;
  };

  const result = referralCode?.trim()
    ? await runReferralTransaction(registerOrLogin)
    : await prisma.$transaction(registerOrLogin);

  // =====================================================
  // VALIDATE USER
  // =====================================================

  if (!result) {
    throw new Error("Unable to retrieve user");
  }

  // =====================================================
  // JWT CONFIG
  // =====================================================

  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    throw new Error("JWT_SECRET is not configured");
  }

  // =====================================================
  // CREATE SESSION EXPIRY
  // =====================================================

  const sessionExpiry = getSessionExpiry(supportsRefresh);
  const { refreshToken, refreshTokenHash } = createRefreshToken();

  // =====================================================
  // CREATE USER SESSION
  // =====================================================

  // const session = await prisma.userSession.create({
  //   data: {
  //     userId: result.id,
  //     isActive: true,
  //     expiresAt: sessionExpiry,
  //   },
  // });

  // ============================================
  // SINGLE DEVICE LOGIN
  // ============================================

  const { tokens, previous } = await prisma.$transaction(async (tx) => {
    // Lock this user row to serialize concurrent logins.
    await tx.$queryRaw`
    SELECT id FROM users
    WHERE id = ${result.id}::uuid
    FOR UPDATE
  `;
// ===============================================
// FINAL ACCOUNT STATUS CHECK
// ===============================================

const currentUser = await tx.user.findUnique({
  where: {
    id: result.id,
  },
  select: {
    account_status: true,
    blocked_reason: true,
    blocked_at: true,
    report_count: true,
  },
});

if (!currentUser) {
  throw new Error("User not found");
}

if (currentUser.account_status === "BLOCKED") {
  throw new AccountBlockedError(
    currentUser.blocked_reason,
    currentUser.blocked_at,
    currentUser.report_count,
  );
}
    // Deactivate all previous sessions.
    const previous = await tx.userSession.findMany({
      where: { userId: result.id, isActive: true },
      select: { id: true },
    });
    await tx.userSession.updateMany({
      where: {
        userId: result.id,
        isActive: true,
      },
      data: {
        isActive: false,
        refreshTokenHash: null,
        logoutAt: new Date(),
      },
    });

    // Create the only active session.
    const session = await tx.userSession.create({
      data: {
        userId: result.id,
        refreshTokenHash,
        isActive: true,
        expiresAt: sessionExpiry,
      },
    });
    return { tokens: issueTokens(session, refreshToken, supportsRefresh), previous };
  });
  for (const session of previous) disconnectSession(session.id);

  // =====================================================
  // FINAL RESPONSE
  // =====================================================

  return {
    user: result,

    ...tokens,

    is_register: isRegister,

    account_status: result.account_status,

    is_account_paused: result.account_status === "PAUSED",
  };
};

/* =========================================================
   LOGOUT
========================================================= */

export const logoutService = async (userId: string, sessionId: string) => {
  const result = await prisma.$transaction(async (tx) => {
    // 1. Lock user to prevent concurrent login/logout updates
    await tx.$queryRaw`
      SELECT id FROM users
      WHERE id = ${userId}::uuid
      FOR UPDATE
    `;

    // 2. Find active session
    const session = await tx.userSession.findFirst({
      where: {
        id: sessionId,
        userId,
        isActive: true,
      },
    });

    if (!session) {
      throw new Error("Session not found or already logged out");
    }

    // 3. Deactivate session
    await tx.userSession.update({
      where: {
        id: sessionId,
      },
      data: {
        isActive: false,
        refreshTokenHash: null,
        logoutAt: new Date(),
      },
    });

    // 4. Remove FCM device token
    await tx.user.update({
      where: {
        id: userId,
      },
      data: {
        device_token: null,
      },
    });

    return {
      message: "Logged out successfully",
    };
  });
  disconnectSession(sessionId);
  return result;
};

// import https from "https";
// import jwt from "jsonwebtoken";
// import { prisma } from "../../../prisma/prismaClient";
// import { generateReferralCode } from "../../../utils/referral";
// import { getNextStep } from "../../../utils/onboardingFlows";

// /* =========================================================
//    MSG91 SEND OTP
// ========================================================= */

// export const sendOtp = async ({
//   phoneNumber,
// }: {
//   phoneNumber: string;
// }) => {
//   if (!phoneNumber) {
//     throw new Error("Phone number is required");
//   }

//   const authKey = process.env.MSG91_AUTH_KEY;
//   const templateId = process.env.MSG91_TEMPLATE_ID;

//   if (!authKey) {
//     throw new Error("MSG91 auth key is not configured");
//   }

//   if (!templateId) {
//     throw new Error("MSG91 template ID is not configured");
//   }

//   // Remove spaces, +91 and any non-numeric characters
//   const cleanedPhone = phoneNumber
//     .replace(/\s+/g, "")
//     .replace(/^\+91/, "")
//     .replace(/^91/, "");

//   if (!/^\d{10}$/.test(cleanedPhone)) {
//     throw new Error("Invalid Indian phone number");
//   }

//   const mobile = `91${cleanedPhone}`;

//   // =========================================================
//   // CHECK WHETHER USER IS ALREADY REGISTERED
//   // =========================================================

//  // =========================================================
// // CHECK WHETHER USER IS ALREADY REGISTERED
// // =========================================================

// // Database stores number like +919876543210
// const formattedNumber = `+91${cleanedPhone}`;

// const existingUser = await prisma.user.findFirst({
//   where: {
//     phone_number: formattedNumber,

//     // Ignore old deleted accounts
//     account_status: {
//       not: "DELETED",
//     },

//     deleted_at: null,
//   },
//   select: {
//     id: true,
//     account_status: true,
//     deleted_at: true,
//   },
// });

// const userAlreadyRegister = !!existingUser;

//   // =========================================================
//   // SEND OTP
//   // =========================================================

//   const otpResponse = await new Promise((resolve, reject) => {
//     const options = {
//       method: "POST",
//       hostname: "control.msg91.com",
//       path: "/api/v5/otp",
//       headers: {
//         authkey: authKey,
//         "Content-Type": "application/json",
//       },
//     };

//     const req = https.request(options, (res) => {
//       let data = "";

//       res.on("data", (chunk) => {
//         data += chunk;
//       });

//       res.on("end", () => {


//         try {
//           const parsedData = JSON.parse(data);

//           if (res.statusCode && res.statusCode >= 400) {
//             return reject(parsedData);
//           }

//           resolve(parsedData);
//         } catch {
//           if (res.statusCode && res.statusCode >= 400) {
//             return reject(new Error(data));
//           }

//           resolve(data);
//         }
//       });
//     });

//     req.on("error", (error) => {
//       reject(error);
//     });

//     req.write(
//       JSON.stringify({
//         template_id: templateId,
//         mobile,
//         otp_length: 6,
//         otp_expiry: 10,
//       }),
//     );

//     req.end();
//   });

//   // =========================================================
//   // RETURN OTP RESPONSE + REGISTER STATUS
//   // =========================================================

//   return {
//     ...(typeof otpResponse === "object" && otpResponse !== null
//       ? otpResponse
//       : { response: otpResponse }),
//     user_already_register: userAlreadyRegister,
//   };
// };
// /* =========================================================
//    MSG91 VERIFY OTP
// ========================================================= */

// interface VerifyOtpParams {
//   phoneNumber: string;
//   otp: string;
//   referralCode?: string;
// }

// export const verifyOtp = ({
//   phoneNumber,
//   otp,
//   referralCode,
// }: VerifyOtpParams): Promise<any> => {
//   return new Promise((resolve, reject) => {
//     const authKey = process.env.MSG91_AUTH_KEY;

//     if (!authKey) {
//       return reject(
//         new Error("MSG91 auth key is not configured"),
//       );
//     }

//     if (!phoneNumber || !otp) {
//       return reject(
//         new Error("Phone & OTP required"),
//       );
//     }

//     /*
//      * Normalize phone number
//      */
//     const cleanedPhone = phoneNumber
//       .replace(/\s+/g, "")
//       .replace(/^\+91/, "")
//       .replace(/^91/, "");

//     if (!/^\d{10}$/.test(cleanedPhone)) {
//       return reject(
//         new Error("Invalid Indian phone number"),
//       );
//     }

//     const mobile = `91${cleanedPhone}`;

//     /*
//      * MSG91 OTP verification API
//      */
//     const path =
//       `/api/v5/otp/verify` +
//       `?otp=${encodeURIComponent(otp)}` +
//       `&mobile=${encodeURIComponent(mobile)}`;

//     const options = {
//       method: "GET",
//       hostname: "control.msg91.com",
//       path,
//       headers: {
//         authkey: authKey,
//       },
//     };

//     const req = https.request(options, (res) => {
//       const chunks: Buffer[] = [];

//       res.on("data", (chunk) => {
//         chunks.push(chunk);
//       });

//       res.on("end", async () => {
//         const body = Buffer.concat(chunks).toString();

//         try {
//           const msg91Response = JSON.parse(body);


//           /*
//            * MSG91 API error
//            */
//           if (res.statusCode && res.statusCode >= 400) {
//             return reject(
//               new Error(
//                 msg91Response?.message ||
//                 "OTP verification failed",
//               ),
//             );
//           }

//           /*
//            * MSG91 normally returns:
//            *
//            * {
//            *   "type": "success",
//            *   "message": "OTP verified successfully"
//            * }
//            */

//           if (msg91Response?.type !== "success") {
//             return reject(
//               new Error(
//                 msg91Response?.message ||
//                 "Invalid OTP",
//               ),
//             );
//           }

//           /*
//            * OTP is verified successfully.
//            *
//            * Now execute the complete application
//            * authentication / registration flow.
//            */
//           try {
//             const result = await handleVerifiedUser({
//               phoneNumber: cleanedPhone,
//               referralCode,
//             });

//             resolve(result);
//           } catch (error) {
//             reject(error);
//           }
//         } catch {
//           reject(
//             new Error(
//               "Invalid response from MSG91",
//             ),
//           );
//         }
//       });
//     });

//     req.on("error", (error) => {
//       reject(error);
//     });

//     req.end();
//   });
// };

// /* =========================================================
//    USER SELECTION
// ========================================================= */

// const userSelect = {
//   id: true,
//   full_name: true,
//   phone_number: true,
//   email: true,
//   birth_date: true,
//   gender: true,
//   gender_option: true,
//   onboarding_completed: true,
//   onboarding_step: true,
//   next_step: true,
//   profile_completion: true,
//   referralCode: true,
//   created_at: true,
// account_status: true,
//   paused_at: true,
//   pause_reason: true,
//   profile: {
//     select: {
//       country: true,
//       state: true,
//       city: true,
//     },
//   },
// };

// /* =========================================================
//    AFTER OTP VERIFIED
// ========================================================= */

// const handleVerifiedUser = async ({
//   phoneNumber,
//   referralCode,
// }: {
//   phoneNumber: string;
//   referralCode?: string;
// }) => {
//   let isRegister = false;

//   /*
//    * Store phone consistently.
//    *
//    * Example:
//    * +919876543210
//    */
//   const formattedNumber = `+91${phoneNumber}`;

//   const result = await prisma.$transaction(
//     async (tx) => {
//       /*
//        * =====================================================
//        * EXISTING USER
//        * =====================================================
//        */

// const existingUser = await tx.user.findFirst({
//   where: {
//     phone_number: formattedNumber,

//     // Only find account that is not deleted
//     account_status: {
//       not: "DELETED",
//     },

//     deleted_at: null,
//   },
// });

// if (existingUser) {
//   // =====================================================
//   // EXISTING ACTIVE / PAUSED USER LOGIN
//   // =====================================================

//   isRegister = false;

//   /*
//    * Mark phone as verified
//    */
//   await tx.user.update({
//     where: {
//       id: existingUser.id,
//     },
//     data: {
//       is_phone_verified: true,
//     },
//   });

//   /*
//    * Fetch user with profile
//    */
//   const userData = await tx.user.findUnique({
//     where: {
//       id: existingUser.id,
//     },
//     select: userSelect,
//   });

//   return userData;
// }

//       /*
//        * =====================================================
//        * NEW USER
//        * =====================================================
//        */

//       isRegister = true;

//       /*
//        * =====================================================
//        * REFERRAL VALIDATION
//        * =====================================================
//        */

//       let referrer: {
//         id: string;
//       } | null = null;

//       if (referralCode) {
//         const normalizedReferralCode =
//           referralCode.trim().toUpperCase();

//         referrer = await tx.user.findFirst({
//           where: {
//             referralCode: normalizedReferralCode,
//             deleted_at: null,
//           },
//           select: {
//             id: true,
//           },
//         });

//         if (!referrer) {
//           throw new Error(
//             "Invalid referral code.",
//           );
//         }
//       }

//       /*
//        * =====================================================
//        * GENERATE NEW USER REFERRAL CODE
//        * =====================================================
//        */

//       const myReferralCode =
//         await generateReferralCode(tx);

//       /*
//        * =====================================================
//        * CREATE USER
//        * =====================================================
//        */

//       const onboardingStep = "VERIFY_PHONE";
//       const nextStep = getNextStep(onboardingStep);

//       const newUser = await tx.user.create({
//         data: {
//           phone_number: formattedNumber,
//           is_phone_verified: true,
//           referralCode: myReferralCode,
//           onboarding_step: onboardingStep,
//           next_step: nextStep,
//           onboarding_completed: false,
//         },
//       });

//       /*
//        * =====================================================
//        * INITIALIZE BALANCES / STATS
//        * =====================================================
//        */

//       const now = new Date();

//       const nextWeek = new Date(now);

//       nextWeek.setDate(
//         nextWeek.getDate() + 7,
//       );

//       /*
//        * Create all initial records
//        *
//        * NOTE:
//        * Prisma interactive transactions should ideally
//        * avoid Promise.all for dependent transaction
//        * operations. Sequential operations are safer.
//        */

//       await tx.wallet.create({
//         data: {
//           userId: newUser.id,
//           balance: 0,
//         },
//       });

//       await tx.datePlanUserStats.create({
//         data: {
//           userId: newUser.id,
//           totalDatePlan: 0,
//           balance: 0,
//           purchasedDataPlan: 0,
//           weeklyLimit: 0,
//           totalDetePlanUsed: 0,
//           lastResetAt: now,
//           nextResetAt: nextWeek,
//         },
//       });

//       await tx.userRoseBalance.create({
//         data: {
//           userId: newUser.id,
//           totalRoses: 0,
//           freeRoses: 0,
//           purchasedRoses: 0,
//           weeklyLimit: 0,
//           totalRosesSent: 0,
//           lastResetAt: now,
//           nextResetAt: nextWeek,
//         },
//       });

//       await tx.userComplimentBalance.create({
//         data: {
//           userId: newUser.id,
//           totalCompliments: 0,
//           freeCompliments: 0,
//           purchasedCompliments: 0,
//           weeklyLimit: 0,
//           totalComplimentsSent: 0,
//           lastResetAt: now,
//           nextResetAt: nextWeek,
//         },
//       });

//       /*
//        * =====================================================
//        * REFERRAL RELATIONSHIP
//        * =====================================================
//        */

//       if (referrer) {

//         /*
//          * Prevent self referral
//          */
//         if (referrer.id === newUser.id) {
//           throw new Error(
//             "You cannot use your own referral code.",
//           );
//         }

//         /*
//          * Check whether already referred
//          */
//         const alreadyReferred =
//           await tx.userReferral.findUnique({
//             where: {
//               referredUserId: newUser.id,
//             },
//           });

//         if (alreadyReferred) {
//           throw new Error(
//             "Referral code has already been applied.",
//           );
//         }

//         /*
//          * Prevent referral loop
//          */
//         const reverseReferral =
//           await tx.userReferral.findFirst({
//             where: {
//               referrerId: newUser.id,
//               referredUserId: referrer.id,
//             },
//           });

//         if (reverseReferral) {
//           throw new Error(
//             "Referral cannot be applied because you have already referred this user.",
//           );
//         }

//         /*
//          * Create referral
//          */
//         await tx.userReferral.create({
//           data: {
//             referrerId: referrer.id,
//             referredUserId: newUser.id,
//             status: "PENDING",
//           },
//         });

//         /*
//          * Update referral statistics
//          */
//         await tx.userReferralStats.upsert({
//           where: {
//             userId: referrer.id,
//           },

//           update: {
//             totalInvites: {
//               increment: 1,
//             },

//             pendingRewards: {
//               increment: 1,
//             },
//           },

//           create: {
//             userId: referrer.id,
//             totalInvites: 1,
//             pendingRewards: 1,
//           },
//         });
//       }

//       /*
//        * =====================================================
//        * FETCH COMPLETE USER
//        * =====================================================
//        */

//       const userData = await tx.user.findUnique({
//         where: {
//           id: newUser.id,
//         },
//         select: userSelect,
//       });

//       return userData;
//     },
//   );

//   /*
//    * =======================================================
//    * JWT
//    * =======================================================
//    */

//   if (!result) {
//     throw new Error(
//       "Unable to retrieve user",
//     );
//   }

//   const jwtSecret = process.env.JWT_SECRET;

//   if (!jwtSecret) {
//     throw new Error("JWT_SECRET is not configured");
//   }

//   /* =========================================================
//      CREATE USER SESSION
//   ========================================================= */

//   const sessionExpiry = new Date();

//   sessionExpiry.setDate(
//     sessionExpiry.getDate() + 30,
//   );

//   const session =
//     await prisma.userSession.create({
//       data: {
//         userId: result.id,
//         isActive: true,
//         expiresAt: sessionExpiry,
//       },
//     });

//   /* =========================================================
//      CREATE JWT
//   ========================================================= */

//   const token = jwt.sign(
//     {
//       userId: result.id,
//       sessionId: session.id,
//     },
//     jwtSecret,
//     {
//       expiresIn: "30d",
//     },
//   );

//   /* =========================================================
//      FINAL RESPONSE
//   ========================================================= */

//  return {
//   user: result,
//   token,
//   is_register: isRegister,

//   // Account status for frontend
//   account_status: result.account_status,

//   // Easy flag for Flutter
//   is_account_paused:
//     result.account_status === "PAUSED",
// };
// };

// export const logoutService = async (
//   userId: string,
//   sessionId: string,
// ) => {
//   const session = await prisma.userSession.findFirst({
//     where: {
//       id: sessionId,
//       userId,
//       isActive: true,
//     },
//   });

//   if (!session) {
//     throw new Error("Session not found or already logged out");
//   }

//   await prisma.userSession.update({
//     where: {
//       id: sessionId,
//     },
//     data: {
//       isActive: false,
//       logoutAt: new Date(),
//     },
//   });

//   return {
//     message: "Logged out successfully",
//   };
// };
