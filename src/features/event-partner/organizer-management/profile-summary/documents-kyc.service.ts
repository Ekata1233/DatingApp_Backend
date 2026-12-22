import { prisma } from "../../../../prisma/prismaClient";

function check(status: string = "NOT_STARTED") {
  return { status, isVerified: status === "VERIFIED" || status === "APPROVED" };
}

export async function getOrganizerDocumentsKyc(partnerId: string, businessId: string) {
  const business = await prisma.businessDetails.findFirst({
    where: { id: businessId, partnerId },
    select: {
      gstNumber: true, gstStatus: true, gstVerificationStatus: true,
      registrationType: true, constitution: true, mcaVerificationStatus: true,
      registrationDocuments: {
        orderBy: { submittedAt: "desc" },
        select: { documentType: true, status: true },
      },
      verifyId: {
        select: {
          aadhaarStatus: true, aadhaarLastFour: true, faceStatus: true, livenessStatus: true,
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
  const documents = [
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
