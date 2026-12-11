import { randomUUID } from "crypto";

import { Prisma } from "@prisma/client";


import {
  AgreementError,
  AgreementIdentity,
  SubmitAgreementInput,
  PARTNER_AGREEMENT_KEY,
  MAX_AGREEMENT_FILE_SIZE,
} from "./agreement.types";

import {
  escapeHtml,
  generateAgreementPdf,
} from "./utils/agreementPdf.util";

import {
  uploadAgreementPdf,
  getAgreementSignedUrl,
  deleteAgreementPdf,
  validatePdfBuffer,
} from "./utils/agreementStorage.util";
import { prisma } from "../../../prisma/prismaClient";

// ==========================================
// GET BUSINESS DETAILS
// ==========================================

// Shared eligibility rules for new and existing organizers.
const canSignAgreement = (business: {
  status: string;
  gstVerificationStatus: string | null;
  panVerificationStatus: string | null;
}) =>
  (business.status === "AGREEMENT_PENDING" ||
    business.status === "ACTIVE") &&
  (business.gstVerificationStatus === "VERIFIED" ||
    business.panVerificationStatus === "VERIFIED");

const verifiedTaxFilter = {
  OR: [
    {
      gstVerificationStatus: "VERIFIED" as const,
    },
    {
      panVerificationStatus: "VERIFIED" as const,
    },
  ],
};

const getBusinessDetails = async (
  identity: AgreementIdentity,
) => {

  const business =
    await prisma.businessDetails.findFirst({
      where: {
        id: identity.businessId,
        partnerId: identity.partnerId,
      },
    });

  if (!business) {
    throw new AgreementError(
      "Business details not found",
      404,
    );
  }

  if (!business.legalName?.trim()) {
    throw new AgreementError(
      "Complete business legal details first",
      400,
    );
  }

  return business;
};

// ==========================================
// GET CURRENT AGREEMENT TEMPLATE
// ==========================================

const getActiveAgreementTemplate =
  async () => {
    const agreement =
      await prisma.partnerAgreement.findUnique({
        where: {
          key: PARTNER_AGREEMENT_KEY,
        },
      });

    if (!agreement || !agreement.isActive) {
      throw new AgreementError(
        "Partner agreement is not available",
        404,
      );
    }

    return agreement;
  };

// ==========================================
// PERSONALIZE AGREEMENT
// ==========================================

const personalizeAgreement = (
  content: string,
  legalName: string,
): string => {
  return content.replace(
    /\{\{partnerLegalName\}\}/g,
    () => escapeHtml(legalName),
  );
};

// ==========================================
// FORMAT AGREEMENT RESPONSE
// ==========================================

const formatAgreementResponse = (
  agreement: {
    id: string;
    title: string;
    content: string;
    businessLegalName: string;
    status: string;
    originalPdfUrl: string;
    signedPdfUrl: string | null;
    signingMethod: string | null;
    signatoryName: string | null;
    designation: string | null;
    hasAcceptedAgreement: boolean;
    rejectionReason: string | null;
    submittedAt: Date | null;
    verifiedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  },
) => {
  return {
    id: agreement.id,

    title: agreement.title,

    content: agreement.content,

    businessLegalName:
      agreement.businessLegalName,

    status: agreement.status,

    originalPdfUrl:
      getAgreementSignedUrl(
        agreement.originalPdfUrl,
      ),

    signedPdfUrl:
      agreement.signedPdfUrl
        ? getAgreementSignedUrl(
            agreement.signedPdfUrl,
          )
        : null,

    signingMethod:
      agreement.signingMethod,

    signatoryName:
      agreement.signatoryName,

    designation:
      agreement.designation,

    hasAcceptedAgreement:
      agreement.hasAcceptedAgreement,

    rejectionReason:
      agreement.rejectionReason,

    submittedAt:
      agreement.submittedAt,

    verifiedAt:
      agreement.verifiedAt,

    createdAt:
      agreement.createdAt,

    updatedAt:
      agreement.updatedAt,
  };
};

// ==========================================
// API 1 - GET PERSONALIZED AGREEMENT
// ==========================================

export const getOrganizerAgreementService =
  async (identity: AgreementIdentity) => {
    const business =
      await getBusinessDetails(identity);
    const existing =
      await prisma.organizerAgreement.findUnique({
        where: {
          businessId: identity.businessId,
        },
      });

    // Return original issued agreement
    // if already generated

    if (existing) {
      return {
        isGenerated: true,

        ...formatAgreementResponse(existing),
      };
    }

    // Otherwise return current global template

    const template =
      await getActiveAgreementTemplate();

    return {
      id: null,

      agreementId: template.id,

      title: template.title,

      content: personalizeAgreement(
        template.content,
        business.legalName!,
      ),

      businessLegalName:
        business.legalName,

      status: "PENDING",

      isGenerated: false,

      originalPdfUrl: null,

      signedPdfUrl: null,

      signingMethod: null,

      signatoryName: null,

      designation: null,

      hasAcceptedAgreement: false,

      rejectionReason: null,

      submittedAt: null,

      verifiedAt: null,
    };
  };

// ==========================================
// API 2 - GENERATE AGREEMENT PDF
// ==========================================

export const generateOrganizerAgreementService =
  async (identity: AgreementIdentity) => {
    const business =
      await getBusinessDetails(identity);

    const existing =
      await prisma.organizerAgreement.findUnique({
        where: {
          businessId: identity.businessId,
        },
      });

    // Prevent duplicate agreements

    if (existing) {
      return {
        isCreated: false,

        agreement:
          formatAgreementResponse(existing),
      };
    }

    if (!canSignAgreement(business)) {
  throw new AgreementError(
    "Business must be ACTIVE or AGREEMENT_PENDING with verified GST or PAN",
    409,
  );
}

    const template =
      await getActiveAgreementTemplate();

    const agreementId = randomUUID();

    const content =
      personalizeAgreement(
        template.content,
        business.legalName!,
      );

    const generatedAt = new Date();

    // Generate PDF

    const pdfBuffer =
      await generateAgreementPdf({
        title: template.title,
        content,
        businessLegalName:
          business.legalName!,
        agreementId,
        generatedAt,
      });

    // Upload original PDF

    const uploaded =
      await uploadAgreementPdf(
        pdfBuffer,
        identity.businessId,
        `original-${agreementId}.pdf`,
      );

    let agreement;
    try {
      agreement =
        await prisma.$transaction(
          async (tx) => {
            const currentBusiness =
              await tx.businessDetails.findFirst({
                where: {
                  id: identity.businessId,
                  partnerId: identity.partnerId,
status: { in: ["AGREEMENT_PENDING", "ACTIVE"] },
                  ...verifiedTaxFilter,
                  legalName: business.legalName,
                },
              });

            if (!currentBusiness) {
              throw new AgreementError(
                "Business details changed. Please try again.",
                409,
              );
            }

            return tx.organizerAgreement.create({
              data: {
                id: agreementId,

                partnerId:
                  identity.partnerId,

                businessId:
                  identity.businessId,

                agreementId:
                  template.id,

                title:
                  template.title,

                content,

                businessLegalName:
                  business.legalName!,

                originalPdfUrl:
                  uploaded.url,

                originalPdfFileId:
                  uploaded.fileId,

                originalPdfHash:
                  uploaded.hash,

                status: "PENDING",

                createdAt: generatedAt,
              },
            });
          },

          {
  isolationLevel: "Serializable",
},
        );

    } catch (error) {
      // Remove unused uploaded PDF

      await deleteAgreementPdf(
        uploaded.fileId,
      );

      // Handle simultaneous generation requests

      if (
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const existingAgreement =
          await prisma.organizerAgreement.findUnique({
            where: {
              businessId: identity.businessId,
            },
          });

        if (existingAgreement) {
          return {
            isCreated: false,

            agreement:
              formatAgreementResponse(
                existingAgreement,
              ),
          };
        }
      }

      throw error;
    }

    return {
      isCreated: true,
      agreement: formatAgreementResponse(agreement),
    };
  };

// ==========================================
// API 3 - DOWNLOAD ORIGINAL AGREEMENT
// ==========================================

export const downloadOrganizerAgreementService =
  async (identity: AgreementIdentity) => {
    await getBusinessDetails(identity);

    const agreement =
      await prisma.organizerAgreement.findUnique({
        where: {
          businessId: identity.businessId,
        },
      });

    if (!agreement) {
      throw new AgreementError(
        "Generate your agreement first",
        404,
      );
    }

    return {
      agreementId: agreement.id,

      fileName:
        `welvors-agreement-${agreement.id}.pdf`,

      downloadUrl:
        getAgreementSignedUrl(
          agreement.originalPdfUrl,
        ),

      expiresIn: 300,
    };
  };

// ==========================================
// API 4 - SUBMIT SIGNED AGREEMENT
// ==========================================

export const submitOrganizerAgreementService =
  async (input: SubmitAgreementInput) => {
    const {
      partnerId,
      businessId,
      signingMethod,
      signatoryName,
      designation,
      hasAcceptedAgreement,
      file,
    } = input;

    const business =
      await getBusinessDetails({
        partnerId,
        businessId,
      });

  if (!canSignAgreement(business)) {
  throw new AgreementError(
    "Business must be ACTIVE or AGREEMENT_PENDING with verified GST or PAN",
    409,
  );
}

    if (!file) {
      throw new AgreementError(
        "Signed agreement PDF is required",
        400,
      );
    }

    if (file.size > MAX_AGREEMENT_FILE_SIZE) {
      throw new AgreementError(
        "PDF must not exceed 10 MB",
        400,
      );
    }

    validatePdfBuffer(file.buffer);

    if (!hasAcceptedAgreement) {
      throw new AgreementError(
        "Agreement acceptance is required",
        400,
      );
    }

    const existing =
      await prisma.organizerAgreement.findUnique({
        where: {
          businessId,
        },
      });

    if (!existing) {
      throw new AgreementError(
        "Generate your agreement first",
        404,
      );
    }

    if (existing.status === "APPROVED") {
      throw new AgreementError(
        "Agreement is already approved",
        409,
      );
    }

    if (
      existing.status === "SUBMITTED" ||
      existing.status === "UNDER_REVIEW"
    ) {
      throw new AgreementError(
        "Agreement is already submitted for verification",
        409,
      );
    }

    // Upload signed PDF

    const uploaded =
      await uploadAgreementPdf(
        file.buffer,
        businessId,
        `signed-${existing.id}-${Date.now()}.pdf`,
      );

    // Reject unchanged original PDF

    if (
      uploaded.hash ===
      existing.originalPdfHash
    ) {
      await deleteAgreementPdf(
        uploaded.fileId,
      );

      throw new AgreementError(
        "Please upload the signed agreement, not the original unsigned PDF",
        400,
      );
    }

    let agreement;

    try {
      agreement =
        await prisma.$transaction(
          async (tx) => {
           const currentBusiness =
  await tx.businessDetails.findFirst({
    where: {
      id: businessId,
      partnerId,

      status: { in: ["AGREEMENT_PENDING", "ACTIVE"] },
                  ...verifiedTaxFilter,
                  legalName:
        existing.businessLegalName,
    },
  });

            if (!currentBusiness) {
              throw new AgreementError(
                "Business details changed or submission is unavailable",
                409,
              );
            }

            const now = new Date();

            const updated =
              await tx.organizerAgreement.updateMany({
                where: {
                  id: existing.id,

                  businessId,

                  updatedAt:
                    existing.updatedAt,

                  status: {
                    in: [
                      "PENDING",
                      "REJECTED",
                    ],
                  },
                },

                data: {
                  signedPdfUrl:
                    uploaded.url,

                  signedPdfFileId:
                    uploaded.fileId,

                  signedPdfHash:
                    uploaded.hash,

                  signingMethod,

                  signatoryName,

                  designation,

                  hasAcceptedAgreement,

                  acceptedAt: now,

                  status: "SUBMITTED",

                  submittedAt: now,

                  rejectionReason: null,

                  adminRemarks: null,

                  verifiedAt: null,

                  verifiedBy: null,
                },
              });

            if (updated.count !== 1) {
              throw new AgreementError(
                "Agreement status has changed. Please refresh.",
                409,
              );
            }

            return tx.organizerAgreement
              .findUniqueOrThrow({
                where: {
                  id: existing.id,
                },
              });
          },

         {
  isolationLevel: "Serializable",
},
        );
    } catch (error) {
      await deleteAgreementPdf(
        uploaded.fileId,
      );

      throw error;
    }

    // Old rejected files are retained privately
    // for audit and retention requirements.

    return formatAgreementResponse(
      agreement,
    );
  };

// ==========================================
// API 5 - GET AGREEMENT STATUS
// ==========================================

export const getOrganizerAgreementStatusService =
  async (identity: AgreementIdentity) => {
    const business =
      await getBusinessDetails(identity);

    const agreement =
      await prisma.organizerAgreement.findUnique({
        where: {
          businessId: identity.businessId,
        },
      });

    if (!agreement) {
      return {
        id: null,

        status: "PENDING",

        businessStatus:
          business.status,

        isGenerated: false,

        isSubmitted: false,

        canSubmit: false,

        canResubmit: false,

        rejectionReason: null,

        submittedAt: null,

        verifiedAt: null,
      };
    }

    return {
      id: agreement.id,

      status: agreement.status,

      businessStatus:
        business.status,

      isGenerated: true,

      isSubmitted:
        !!agreement.submittedAt,

     canSubmit:
  agreement.status === "PENDING" &&
  canSignAgreement(business),

canResubmit:
  agreement.status === "REJECTED" &&
  canSignAgreement(business),

      signingMethod:
        agreement.signingMethod,

      signatoryName:
        agreement.signatoryName,

      designation:
        agreement.designation,

      rejectionReason:
        agreement.rejectionReason,

      submittedAt:
        agreement.submittedAt,

      verifiedAt:
        agreement.verifiedAt,

      signedPdfUrl:
        agreement.signedPdfUrl
          ? getAgreementSignedUrl(
              agreement.signedPdfUrl,
            )
          : null,
    };
  };