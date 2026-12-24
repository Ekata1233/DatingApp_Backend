import { google } from "googleapis";
import { Environment, Type } from "@apple/app-store-server-library";
import { getAppleConfig, createAppleClient, createAppleVerifier } from "./appleStore";

export interface VerifiedStorePurchase {
  platform: "ANDROID" | "IOS";
  productId: string;
  transactionId: string;
  originalTransactionId?: string;
  purchaseDate: Date;
  expiryDate: Date;
  autoRenew: boolean;
  storeStatus: string;
  environment: string;
  rawResponse: unknown;
}

// ==========================================
// GOOGLE PLAY
// ==========================================

const googleCredentials = JSON.parse(
  Buffer.from(
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64!,
    "base64",
  ).toString("utf8"),
);

const googleAuth = new google.auth.GoogleAuth({
  credentials: googleCredentials,
  scopes: ["https://www.googleapis.com/auth/androidpublisher"],
});

const androidPublisher = google.androidpublisher({
  version: "v3",
  auth: googleAuth,
});

export const verifyGooglePurchase = async (
  purchaseToken: string,
  expectedProductId: string,
): Promise<VerifiedStorePurchase> => {
  const response = await androidPublisher.purchases.subscriptionsv2.get({
    packageName: process.env.GOOGLE_PLAY_PACKAGE_NAME!,
    token: purchaseToken,
  });

  const subscription = response.data;

  const lineItem = subscription.lineItems?.find(
    (item) => item.productId === expectedProductId,
  );

  if (!lineItem) {
    throw new Error("Google Play product does not match selected package");
  }

  const state = subscription.subscriptionState;

  // Grant access during grace period and until the
  // paid expiry after cancellation.
  const allowedStates = [
    "SUBSCRIPTION_STATE_ACTIVE",
    "SUBSCRIPTION_STATE_IN_GRACE_PERIOD",
    "SUBSCRIPTION_STATE_CANCELED",
  ];

  if (!state || !allowedStates.includes(state)) {
    throw new Error(`Google Play subscription is not eligible: ${state}`);
  }

  if (!lineItem.expiryTime) {
    throw new Error("Google Play expiry date missing");
  }

  const expiryDate = new Date(lineItem.expiryTime);

  if (Number.isNaN(expiryDate.getTime()) || expiryDate <= new Date()) {
    throw new Error("Google Play subscription expired");
  }

  if (!subscription.startTime) {
    throw new Error("Google Play purchase date missing");
  }

  const purchaseDate = new Date(subscription.startTime);

  if (Number.isNaN(purchaseDate.getTime())) {
    throw new Error("Invalid Google Play purchase date");
  }

  const transactionId = lineItem.latestSuccessfulOrderId;

  if (!transactionId) {
    throw new Error("Google Play order ID missing");
  }

  return {
    platform: "ANDROID",
    productId: expectedProductId,
    transactionId,
    purchaseDate,
    expiryDate,
    autoRenew: lineItem.autoRenewingPlan?.autoRenewEnabled === true,
    storeStatus: state,
    environment: subscription.testPurchase ? "TEST" : "PRODUCTION",
    rawResponse: subscription,
  };
};

// // ==========================================
// // APPLE APP STORE
// // ==========================================

// const applePrivateKey = Buffer.from(
//   process.env.APPLE_PRIVATE_KEY_BASE64!,
//   "base64",
// ).toString("utf8");

// const appleRootCertificates = readdirSync(
//   process.env.APPLE_ROOT_CA_PATH!,
// )
//   .filter((file) => file.endsWith(".cer"))
//   .map((file) =>
//     readFileSync(
//       join(process.env.APPLE_ROOT_CA_PATH!, file),
//     ),
//   );

// const createAppleClient = (environment: Environment) =>
//   new AppStoreServerAPIClient(
//     applePrivateKey,
//     process.env.APPLE_KEY_ID!,
//     process.env.APPLE_ISSUER_ID!,
//     process.env.APPLE_BUNDLE_ID!,
//     environment,
//   );

// const createAppleVerifier = (environment: Environment) =>
//   new SignedDataVerifier(
//     appleRootCertificates,
//     true,
//     environment,
//     process.env.APPLE_BUNDLE_ID!,
//     environment === Environment.PRODUCTION
//       ? Number(process.env.APPLE_APP_ID)
//       : undefined,
//   );

// export const verifyApplePurchase = async (
//   transactionId: string,
//   expectedProductId: string,
// ): Promise<VerifiedStorePurchase> => {
//   let lastError: unknown;

//   for (const environment of [
//     Environment.PRODUCTION,
//     Environment.SANDBOX,
//   ]) {
//     try {
//       const client = createAppleClient(environment);
//       const verifier = createAppleVerifier(environment);

//       const response =
//         await client.getAllSubscriptionStatuses(transactionId);

//       const transactions = (response.data ?? []).flatMap(
//         (group) => group.lastTransactions ?? [],
//       );

//       // Verify each signed transaction, not merely decode it.
//       for (const item of transactions) {
//         if (!item.signedTransactionInfo) continue;

//         const tx = await verifier.verifyAndDecodeTransaction(
//           item.signedTransactionInfo,
//         );

//         if (tx.productId !== expectedProductId) continue;

//         if (
//           !tx.expiresDate ||
//           !tx.purchaseDate ||
//           !tx.transactionId ||
//           !tx.originalTransactionId
//         ) {
//           continue;
//         }

//         const expiryDate = new Date(tx.expiresDate);
//         const purchaseDate = new Date(tx.purchaseDate);

//         // Apple status 1 = active, 4 = billing grace period.
//         // Status 3 = billing retry without grace entitlement.
//         const eligibleStatus =
//           item.status === 1 || item.status === 4;

//         if (
//           !eligibleStatus ||
//           tx.revocationDate ||
//           expiryDate <= new Date()
//         ) {
//           continue;
//         }

//         let autoRenew = false;

//         if (item.signedRenewalInfo) {
//           const renewal =
//             await verifier.verifyAndDecodeRenewalInfo(
//               item.signedRenewalInfo,
//             );

//           autoRenew = renewal.autoRenewStatus === 1;
//         }

//         return {
//           platform: "IOS",
//           productId: expectedProductId,
//           transactionId: tx.transactionId,
//           originalTransactionId:
//             tx.originalTransactionId,
//           purchaseDate,
//           expiryDate,
//           autoRenew,
//           storeStatus: String(item.status),
//           environment,
//           rawResponse: {
//             transaction: tx,
//             status: item.status,
//           },
//         };
//       }

//       throw new Error(
//         "No eligible Apple subscription for this product",
//       );
//     } catch (error) {
//       lastError = error;

//       // Production-to-sandbox fallback must only occur for
//       // Apple's documented environment mismatch response.
//       // Do not automatically retry all failures in sandbox.
//       if (environment === Environment.PRODUCTION) {
//         const code = (error as any)?.apiError;
//         if (code === 4040010) continue;
//       }

//       break;
//     }
//   }

//   throw lastError instanceof Error
//     ? lastError
//     : new Error("Apple subscription verification failed");
// };

// ==========================================
// APPLE APP STORE
// ==========================================

export const verifyApplePurchase = async (
  transactionId: string,
  expectedProductId: string,
  userId: string,
): Promise<VerifiedStorePurchase> => {
  // Apple credentials are loaded only when
  // an iOS purchase verification is requested.
  const config = getAppleConfig();

  const environment = process.env.APPLE_PACKAGE_ENVIRONMENT ?? Environment.PRODUCTION;
  if (
    environment !== Environment.PRODUCTION &&
    !(environment === Environment.SANDBOX && process.env.NODE_ENV !== "production")
  ) {
    throw new Error("Invalid Apple package environment");
  }

  console.log("Apple subscription verification", { environment });
  const client = createAppleClient(environment, config);

  const verifier = createAppleVerifier(environment, config);

  const { signedTransactionInfo } = await client.getTransactionInfo(transactionId);
  if (!signedTransactionInfo) throw new Error("Missing Apple transaction");
  const submitted = await verifier.verifyAndDecodeTransaction(signedTransactionInfo);
  const matchesAccount = (token?: string) =>
    token == null || token.toLowerCase() === userId.toLowerCase();
  if (
    submitted.transactionId !== transactionId ||
    submitted.productId !== expectedProductId ||
    !submitted.originalTransactionId ||
    submitted.type !== Type.AUTO_RENEWABLE_SUBSCRIPTION ||
    submitted.bundleId !== config.bundleId ||
    submitted.environment !== environment ||
    submitted.revocationDate != null ||
    submitted.isUpgraded ||
    !matchesAccount(submitted.appAccountToken)
  ) {
    throw new Error("Apple transaction does not match the requested subscription or account");
  }

  const response = await client.getAllSubscriptionStatuses(transactionId);

  const transactions = (response.data ?? []).flatMap(
    (group) => group.lastTransactions ?? [],
  );

  const context = { environment, expectedProductId };
  console.log("Apple subscription response", { ...context, count: transactions.length });

  for (const item of transactions) {
    if (!item.signedTransactionInfo) {
      console.warn("Apple subscription missing signed transaction", context);
      continue;
    }

    const tx = await verifier.verifyAndDecodeTransaction(
      item.signedTransactionInfo,
    );

    const logResult = (reason: string, effectiveExpiry?: Date) =>
      console.log("Apple subscription eligibility", {
        ...context,
        returnedProductId: tx.productId,
        status: item.status,
        expiresAt: tx.expiresDate == null ? null : new Date(tx.expiresDate),
        revokedAt: tx.revocationDate == null ? null : new Date(tx.revocationDate),
        effectiveExpiry,
        reason,
      });

    // Apple may return other subscriptions and newer renewals for this account.
    if (tx.originalTransactionId !== submitted.originalTransactionId) {
      logResult("Different subscription chain");
      continue;
    }
    if (
      tx.type !== Type.AUTO_RENEWABLE_SUBSCRIPTION ||
      tx.bundleId !== config.bundleId ||
      tx.environment !== environment ||
      tx.isUpgraded ||
      !matchesAccount(tx.appAccountToken) ||
      (submitted.purchaseDate != null && tx.purchaseDate != null &&
        tx.purchaseDate < submitted.purchaseDate)
    ) {
      logResult("Invalid current transaction or account");
      continue;
    }
    if (tx.productId !== expectedProductId) {
      logResult("Product ID mismatch");
      continue;
    }

    if (
      !tx.expiresDate ||
      !tx.purchaseDate ||
      !tx.transactionId ||
      !tx.originalTransactionId
    ) {
      logResult("Missing required transaction fields");
      continue;
    }

    // ==========================================
    // SUBSCRIPTION STATUS VALIDATION
    // ==========================================

    const purchaseDate = new Date(tx.purchaseDate);

    let expiryDate = new Date(tx.expiresDate);

    let autoRenew = false;

    const renewal = item.signedRenewalInfo
      ? await verifier.verifyAndDecodeRenewalInfo(item.signedRenewalInfo)
      : null;

    if (renewal && renewal.originalTransactionId !== tx.originalTransactionId) {
      logResult("Renewal belongs to another subscription");
      continue;
    }
    if (renewal) {
      autoRenew = renewal.autoRenewStatus === 1;
    }

    // ==========================================
    // REVOKED SUBSCRIPTION
    // ==========================================

    if (tx.revocationDate != null) {
      logResult("Revoked");
      continue;
    }

    // ==========================================
    // BILLING GRACE PERIOD
    // ==========================================

    if (item.status === 4) {
      if (!renewal?.gracePeriodExpiresDate) {
        logResult("Missing grace period expiry");
        continue;
      }

      expiryDate = new Date(renewal.gracePeriodExpiresDate);
    }

    // ==========================================
    // ACTIVE SUBSCRIPTION VALIDATION
    // ==========================================

    const eligibleStatus = item.status === 1 || item.status === 4;

    if (
      !eligibleStatus ||
      !Number.isFinite(expiryDate.getTime()) ||
      expiryDate.getTime() <= Date.now()
    ) {
      logResult(
        !eligibleStatus ? "Ineligible status" :
          !Number.isFinite(expiryDate.getTime()) ? "Invalid expiry" : "Expired",
        expiryDate,
      );
      continue;
    }

    logResult("Eligible", expiryDate);
    return {
      platform: "IOS",
      productId: expectedProductId,
      transactionId: tx.transactionId,
      originalTransactionId: tx.originalTransactionId,
      purchaseDate,
      expiryDate,
      autoRenew,
      storeStatus: String(item.status),
      environment,
      rawResponse: {
        transaction: tx,
        status: item.status,
      },
    };
  }

  throw new Error("No eligible Apple subscription for this product");
};
