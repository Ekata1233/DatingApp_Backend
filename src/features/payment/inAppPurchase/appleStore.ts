import {
  AppStoreServerAPIClient,
  Environment,
  SignedDataVerifier,
} from "@apple/app-store-server-library";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";


export const getAppleConfig = () => {
  const {
    APPLE_PRIVATE_KEY_BASE64,
    APPLE_ROOT_CA_PATH,
    APPLE_KEY_ID,
    APPLE_ISSUER_ID,
    APPLE_BUNDLE_ID,
    APPLE_APP_ID,
  } = process.env;

  if (
    !APPLE_PRIVATE_KEY_BASE64 ||
    !APPLE_ROOT_CA_PATH ||
    !APPLE_KEY_ID ||
    !APPLE_ISSUER_ID ||
    !APPLE_BUNDLE_ID
  ) {
    throw new Error("Apple App Store purchase verification is not configured");
  }

  const applePrivateKey = Buffer.from(
    APPLE_PRIVATE_KEY_BASE64,
    "base64",
  ).toString("utf8");

  const appleRootCertificates = readdirSync(APPLE_ROOT_CA_PATH)
    .filter((file) => file.endsWith(".cer"))
    .map((file) => readFileSync(join(APPLE_ROOT_CA_PATH, file)));

  if (!appleRootCertificates.length) {
    throw new Error("No Apple root certificates found");
  }

  return {
    applePrivateKey,
    appleRootCertificates,
    keyId: APPLE_KEY_ID,
    issuerId: APPLE_ISSUER_ID,
    bundleId: APPLE_BUNDLE_ID,
    appId: APPLE_APP_ID,
  };
};

export const createAppleClient = (
  environment: Environment,
  config: ReturnType<typeof getAppleConfig>,
) =>
  new AppStoreServerAPIClient(
    config.applePrivateKey,
    config.keyId,
    config.issuerId,
    config.bundleId,
    environment,
  );

export const createAppleVerifier = (
  environment: Environment,
  config: ReturnType<typeof getAppleConfig>,
) => {
  if (
    environment === Environment.PRODUCTION &&
    (!config.appId ||
      !Number.isFinite(Number(config.appId)) ||
      Number(config.appId) <= 0)
  ) {
    throw new Error("APPLE_APP_ID is required for production verification");
  }

  return new SignedDataVerifier(
    config.appleRootCertificates,
    true,
    environment,
    config.bundleId,
    environment === Environment.PRODUCTION ? Number(config.appId) : undefined,
  );
};

