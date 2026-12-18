import type { Prisma, VerifyId } from "@prisma/client";
import { OrganizerOnboardingError } from "./organizer.types";

export const advanceToBusinessDetails = (partnerId: string, businessId: string) => ({
  where: {
    id: businessId,
    partnerId,
    status: { in: ["DRAFT", "CHANGES_REQUIRED"] },
    onboardingStep: "PERSONAL_DETAILS",
  },
  data: { onboardingStep: "BUSINESS_DETAILS" },
} satisfies Prisma.BusinessDetailsUpdateManyArgs);

export const submittedRegistration = {
  documentType: { in: ["UDYAM", "CIN"] },
  status: { in: ["PENDING", "UNDER_REVIEW", "VERIFIED"] },
} satisfies Prisma.BusinessRegistrationDocumentWhereInput;

const verifiedRegistration = {
  documentType: submittedRegistration.documentType,
  status: "VERIFIED",
} satisfies Prisma.BusinessRegistrationDocumentWhereInput;

export const verifiedDocuments = {
  where: verifiedRegistration,
  select: { documentType: true, status: true },
  take: 1,
};

export const verifiedBusinessFilter = {
  OR: [
    { gstVerificationStatus: "VERIFIED" },
    { registrationDocuments: { some: verifiedRegistration } },
  ],
} satisfies Prisma.BusinessDetailsWhereInput;

export function hasVerifiedBusinessProof(business: {
  gstVerificationStatus: string;
  registrationDocuments: { documentType: string; status: string }[];
}) {
  return business.gstVerificationStatus === "VERIFIED" || business.registrationDocuments.some(
    doc => doc.status === "VERIFIED" && (doc.documentType === "UDYAM" || doc.documentType === "CIN"),
  );
}

export const normalizeName = (name: string) =>
  name.trim().toUpperCase().replace(/\s+/g, " ");

export const organizerNamesMatch = (actual: string, expected: string) => {
  const actualName = normalizeName(actual);
  const expectedName = normalizeName(expected);
  if (actualName === expectedName) {
    return actualName.length > 0;
  }

  const actualParts = actualName.split(" ");
  const expectedParts = expectedName.split(" ");
  return actualParts.length >= 2 &&
    expectedParts.length >= 2 &&
    actualParts[0] === expectedParts[0] &&
    actualParts[actualParts.length - 1] === expectedParts[expectedParts.length - 1];
};

export function requireOrganizerIdentity(
  verification: Pick<VerifyId, "aadhaarStatus" | "aadhaarName" | "faceStatus" | "livenessStatus"> | null,
  fullName: string,
) {
  if (verification?.aadhaarStatus !== "VERIFIED" || !organizerNamesMatch(verification.aadhaarName ?? "", fullName)) {
    throw new OrganizerOnboardingError(409, "Complete Aadhaar verification for this name");
  }
  if (verification.faceStatus !== "VERIFIED" || verification.livenessStatus !== "VERIFIED") {
    throw new OrganizerOnboardingError(409, "Complete live selfie verification");
  }
}
