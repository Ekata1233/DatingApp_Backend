import { prisma } from "../../../../prisma/prismaClient";
import { decryptText } from "../../../../utils/encryption";

function check(status: string = "NOT_STARTED") {
  return { status, isVerified: status === "VERIFIED" || status === "APPROVED" };
}

function businessPan(encrypted: string | null, lastFour: string | null) {
  if (encrypted) {
    try {
      return decryptText(encrypted);
    } catch {
      // Older records may only have a usable suffix.
    }
  }
  return lastFour ? `******${lastFour}` : null;
}

export async function getOrganizerDocumentsKyc(partnerId: string, businessId: string) {
  const business = await prisma.businessDetails.findFirst({
    where: { id: businessId, partnerId },
    select: {
      legalName: true, panName: true, panNumberEncrypted: true, panLastFour: true,
      panVerificationStatus: true, gstNumber: true, gstStatus: true, gstVerificationStatus: true,
      registrationType: true, constitution: true, mcaVerificationStatus: true,
      registrationDocuments: {
        orderBy: { submittedAt: "desc" },
        select: { documentType: true, status: true },
      },
      verifyId: {
        select: {
          aadhaarStatus: true, aadhaarLastFour: true, panStatus: true, panLastFour: true,
          isPanNameMatched: true, faceStatus: true, livenessStatus: true,
        },
      },
      bankDetails: {
        where: { isActive: true, deactivatedAt: null },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { bankName: true, accountNumberLastFour: true, verificationStatus: true },
      },
      organizerAgreement: { select: { status: true } },
    },
  });
  if (!business) return null;

  const identity = business.verifyId;
  const bank = business.bankDetails[0];
  const registration = business.registrationDocuments.find(doc =>
    business.registrationType ? doc.documentType === business.registrationType : doc.documentType !== "UDYAM",
  );
  const documentType = registration?.documentType ?? business.registrationType;
  const udyam = business.registrationDocuments.find(doc => doc.documentType === "UDYAM");
  const face = identity?.faceStatus ?? "NOT_STARTED";
  const liveness = identity?.livenessStatus ?? "NOT_STARTED";
  const normalize = (name: string) => name.trim().replace(/\s+/g, " ").toUpperCase();
  const documents = [
    {
      key: "BUSINESS_PAN", label: "Business PAN", ...check(business.panVerificationStatus),
      number: businessPan(business.panNumberEncrypted, business.panLastFour),
      isNameMatched: business.panName && business.legalName
        ? normalize(business.panName) === normalize(business.legalName) : null,
    },
    {
      key: "GSTIN", label: "GSTIN", ...check(business.gstVerificationStatus),
      number: business.gstNumber, gstStatus: business.gstStatus,
    },
    {
      key: documentType === "CIN" ? "CIN" : "REGISTRATION",
      label: documentType === "CIN" ? "CIN" : "Registration document",
      ...check(registration?.status ?? business.mcaVerificationStatus),
      documentType,
      constitution: business.constitution,
    },
    { key: "UDYAM", label: "Udyam", ...check(udyam?.status) },
    {
      key: "AADHAAR", label: "Aadhaar", ...check(identity?.aadhaarStatus),
      lastFour: identity?.aadhaarLastFour ?? null,
    },
    {
      key: "PERSONAL_PAN", label: "Personal PAN", ...check(identity?.panStatus),
      lastFour: identity?.panLastFour ?? null, isNameMatched: identity?.isPanNameMatched ?? null,
    },
    {
      key: "LIVE_SELFIE", label: "Live selfie", ...check(face === "VERIFIED" ? liveness : face),
      faceStatus: face, livenessStatus: liveness,
    },
    {
      key: "BANK_DETAILS", label: "Bank details", ...check(bank?.verificationStatus),
      bankName: bank?.bankName ?? null, lastFour: bank?.accountNumberLastFour ?? null,
    },
    { key: "AGREEMENT", label: "Agreement", ...check(business.organizerAgreement?.status) },
  ];
  return {
    businessId,
    verifiedCount: documents.filter(doc => doc.isVerified).length,
    totalCount: documents.length,
    documents,
  };
}
