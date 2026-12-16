import { Prisma } from "@prisma/client";


import {
  AgreementError,
} from "../../event-partner/agreement/agreement.types";

import {
  getAgreementSignedUrl,
} from "../../event-partner/agreement/utils/agreementStorage.util";

import {
  GetOrganizerAgreementsInput,
  ReviewOrganizerAgreementInput,
} from "./organizerAgreement.types";
import { prisma } from "../../../prisma/prismaClient";

// ==========================================
// GET ALL ORGANIZER AGREEMENTS
// ==========================================

export const getAllOrganizerAgreementsService =
  async (
    input: GetOrganizerAgreementsInput,
  ) => {
    const {
      page,
      limit,
      status,
      signingMethod,
      search,
    } = input;

    const skip =
      (page - 1) * limit;

    // ======================================
    // BUILD FILTERS
    // ======================================

// ======================================
// BUILD FILTERS
// ======================================

const searchText = search?.trim();

const where = {
  ...(status ? { status } : {}),

  ...(signingMethod ? { signingMethod } : {}),

  ...(searchText
    ? {
        OR: [
          {
            businessLegalName: {
              contains: searchText,
              mode: "insensitive" as const,
            },
          },
          {
            signatoryName: {
              contains: searchText,
              mode: "insensitive" as const,
            },
          },
          {
            business: {
              is: {
                brandName: {
                  contains: searchText,
                  mode: "insensitive" as const,
                },
              },
            },
          },
        ],
      }
    : {}),
};

    // ======================================
    // FETCH DATA AND COUNTS
    // ======================================

    const [
      items,
      totalItems,
      pendingCount,
      submittedCount,
      underReviewCount,
      approvedCount,
      rejectedCount,
    ] = await prisma.$transaction([
      prisma.organizerAgreement.findMany({
        where,

        skip,

        take: limit,

        orderBy: {
          updatedAt: "desc",
        },

        select: {
          id: true,

          partnerId: true,

          businessId: true,

          title: true,

          businessLegalName: true,

          signingMethod: true,

          signatoryName: true,

          designation: true,

          status: true,

          rejectionReason: true,

          submittedAt: true,

          verifiedAt: true,

          createdAt: true,

          updatedAt: true,

          business: {
            select: {
              id: true,
              legalName: true,
              brandName: true,
              status: true,
              principalPlace: true,
              state: true,
              registeredPincode: true,
            },
          },
        },
      }),

      prisma.organizerAgreement.count({
        where,
      }),

      prisma.organizerAgreement.count({
        where: {
          status: "PENDING",
        },
      }),

      prisma.organizerAgreement.count({
        where: {
          status: "SUBMITTED",
        },
      }),

      prisma.organizerAgreement.count({
        where: {
          status: "UNDER_REVIEW",
        },
      }),

      prisma.organizerAgreement.count({
        where: {
          status: "APPROVED",
        },
      }),

      prisma.organizerAgreement.count({
        where: {
          status: "REJECTED",
        },
      }),
    ]);

    return {
      counts: {
        pendingCount,
        submittedCount,
        underReviewCount,
        approvedCount,
        rejectedCount,

        totalCount:
          pendingCount +
          submittedCount +
          underReviewCount +
          approvedCount +
          rejectedCount,
      },

      items,

      pagination: {
        page,
        limit,
        totalItems,

        totalPages:
          Math.ceil(totalItems / limit),

        hasNextPage:
          page * limit < totalItems,

        hasPreviousPage:
          page > 1,
      },
    };
  };

// ==========================================
// GET ORGANIZER AGREEMENT DETAILS
// ==========================================

export const getOrganizerAgreementDetailsService =
  async (agreementId: string) => {
    const agreement =
      await prisma.organizerAgreement.findUnique({
        where: {
          id: agreementId,
        },

        include: {
          business: {
            select: {
              id: true,
              partnerId: true,
              legalName: true,
              tradeName: true,
              brandName: true,
              constitution: true,
              gstNumber: true,
              principalPlace: true,
              state: true,
              registeredPincode: true,
              status: true,
            },
          },
        },
      });

    if (!agreement) {
      throw new AgreementError(
        "Organizer agreement not found",
        404,
      );
    }

    return {
      id: agreement.id,

      partnerId:
        agreement.partnerId,

      businessId:
        agreement.businessId,

      agreementId:
        agreement.agreementId,

      title:
        agreement.title,

      content:
        agreement.content,

      businessLegalName:
        agreement.businessLegalName,

      business:
        agreement.business,

      originalPdfUrl:
        getAgreementSignedUrl(
          agreement.originalPdfUrl,
        ),

      originalPdfHash:
        agreement.originalPdfHash,

      signedPdfUrl:
        agreement.signedPdfUrl
          ? getAgreementSignedUrl(
              agreement.signedPdfUrl,
            )
          : null,

      signedPdfHash:
        agreement.signedPdfHash,

      signingMethod:
        agreement.signingMethod,

      signatoryName:
        agreement.signatoryName,

      designation:
        agreement.designation,

      hasAcceptedAgreement:
        agreement.hasAcceptedAgreement,

      acceptedAt:
        agreement.acceptedAt,

      status:
        agreement.status,

      rejectionReason:
        agreement.rejectionReason,

      adminRemarks:
        agreement.adminRemarks,

      submittedAt:
        agreement.submittedAt,

      verifiedAt:
        agreement.verifiedAt,

      verifiedBy:
        agreement.verifiedBy,

      createdAt:
        agreement.createdAt,

      updatedAt:
        agreement.updatedAt,
    };
  };

// ==========================================
// REVIEW ORGANIZER AGREEMENT
// ==========================================

export const reviewOrganizerAgreementService =
  async (
    input: ReviewOrganizerAgreementInput,
  ) => {
    const {
      agreementId,
      adminId,
      status,
      rejectionReason,
      adminRemarks,
      verificationChecks,
    } = input;

    return prisma.$transaction(
      async (tx) => {
        // ==================================
        // STEP 1 - GET AGREEMENT
        // ==================================

        const agreement =
          await tx.organizerAgreement.findUnique({
            where: {
              id: agreementId,
            },

            include: {
              business: true,
            },
          });

        if (!agreement) {
          throw new AgreementError(
            "Organizer agreement not found",
            404,
          );
        }

        // ==================================
        // STEP 2 - VALIDATE CURRENT STATUS
        // ==================================

        if (agreement.status === "APPROVED") {
          throw new AgreementError(
            "Agreement is already approved",
            409,
          );
        }

        if (
          agreement.status === "PENDING" ||
          agreement.status === "REJECTED"
        ) {
          throw new AgreementError(
            "Organizer must submit a signed agreement first",
            409,
          );
        }

        if (
          !agreement.signedPdfUrl ||
          !agreement.hasAcceptedAgreement
        ) {
          throw new AgreementError(
            "Signed agreement is incomplete",
            400,
          );
        }

        // ==================================
        // STEP 3 - VALIDATE APPROVAL
        // ==================================

        if (status === "APPROVED") {
          if (
            !verificationChecks ||
            !verificationChecks.businessDetailsVerified ||
            !verificationChecks.documentContentVerified ||
            !verificationChecks.signatureVerified ||
            !verificationChecks.signatoryVerified ||
            !verificationChecks.stampDutyVerified
          ) {
            throw new AgreementError(
              "Complete all verification checks",
              400,
            );
          }

          if (
            agreement.business.status !== "AGREEMENT_PENDING" &&
            agreement.business.status !== "ACTIVE"
          ) {
            throw new AgreementError(
              "Business is not ready for activation",
              409,
            );
          }

          if (
            agreement.business.gstVerificationStatus !== "VERIFIED" &&
            agreement.business.panVerificationStatus !== "VERIFIED"
          ) {
            throw new AgreementError("Complete GST or PAN verification first", 400);
          }

          if (
            agreement.business.legalName !==
            agreement.businessLegalName
          ) {
            throw new AgreementError(
              "Business legal name does not match the issued agreement",
              409,
            );
          }
        }

        // ==================================
        // STEP 4 - VALIDATE REJECTION
        // ==================================

        if (
          status === "REJECTED" &&
          !rejectionReason?.trim()
        ) {
          throw new AgreementError(
            "Rejection reason is required",
            400,
          );
        }

        // ==================================
        // STEP 5 - PREPARE REVIEW DATA
        // ==================================

        const isFinalReview =
          status === "APPROVED" ||
          status === "REJECTED";

        const now = new Date();

        const reviewRemarks =
          status === "APPROVED"
            ? [
                adminRemarks,
                "Verification checklist completed:",
                "Business details verified",
                "Agreement content verified",
                "Signature verified",
                "Authorized signatory verified",
                "Stamp duty verified",
              ]
                .filter(Boolean)
                .join("\n")
            : adminRemarks ?? null;

        // ==================================
        // STEP 6 - UPDATE AGREEMENT
        // ==================================

        const updated =
          await tx.organizerAgreement.updateMany({
            where: {
              id: agreementId,

              updatedAt:
                agreement.updatedAt,

              status: {
                in: [
                  "SUBMITTED",
                  "UNDER_REVIEW",
                ],
              },
            },

            data: {
              status,

              adminRemarks:
                reviewRemarks,

              rejectionReason:
                status === "REJECTED"
                  ? rejectionReason
                  : null,

              verifiedBy:
                isFinalReview
                  ? adminId
                  : null,

              verifiedAt:
                isFinalReview
                  ? now
                  : null,
            },
          });

        if (updated.count !== 1) {
          throw new AgreementError(
            "Agreement status changed. Please refresh.",
            409,
          );
        }

        // ==================================
        // STEP 7 - ACTIVATE BUSINESS
        // ==================================

        let businessStatus =
          agreement.business.status;

        if (status === "APPROVED") {
          const activated =
            await tx.businessDetails.updateMany({
              where: {
                id: agreement.businessId,

                status: { in: ["AGREEMENT_PENDING", "ACTIVE"] },
                OR: [
                  { gstVerificationStatus: "VERIFIED" },
                  { panVerificationStatus: "VERIFIED" },
                ],

                legalName:
                  agreement.businessLegalName,
              },

              data: {
                status: "ACTIVE",
              },
            });

          if (activated.count !== 1) {
            throw new AgreementError(
              "Business could not be activated",
              409,
            );
          }

          businessStatus = "ACTIVE";
        }

        // ==================================
        // STEP 8 - RETURN RESPONSE
        // ==================================

        const result =
          await tx.organizerAgreement.findUniqueOrThrow({
            where: {
              id: agreementId,
            },
          });

        return {
          id: result.id,

          partnerId:
            result.partnerId,

          businessId:
            result.businessId,

          status:
            result.status,

          businessStatus,

          rejectionReason:
            result.rejectionReason,

          adminRemarks:
            result.adminRemarks,

          verifiedBy:
            result.verifiedBy,

          verifiedAt:
            result.verifiedAt,

          updatedAt:
            result.updatedAt,
        };
      },

      {
  isolationLevel: "Serializable",
},
    );
  };