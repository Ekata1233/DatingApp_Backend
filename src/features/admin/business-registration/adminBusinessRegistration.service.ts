import { Prisma } from "@prisma/client";

import { prisma } from "../../../prisma/prismaClient";

import {
  BusinessRegistrationError,
} from "../../event-partner/business-registration/businessRegistration.types";

import {
  registrationDocumentSelect,
} from "../../event-partner/business-registration/businessRegistration.service";

import {
  getRegistrationPdfUrl,
} from "../../event-partner/business-registration/businessRegistration.imagekit";

import {
  GetAdminRegistrationDocumentsQuery,
  ReviewRegistrationDocumentInput,
} from "./adminBusinessRegistration.types";

// ==========================================
// ADMIN DOCUMENT SELECT
// ==========================================

const adminDocumentSelect = {
  ...registrationDocumentSelect,

  verifiedById: true,

  adminNote: true,

  business: {
    select: {
      id: true,

      legalName: true,

      brandName: true,

      logoUrl: true,

      constitution: true,

      gstVerificationStatus: true,

      panVerificationStatus: true,

      mcaVerificationStatus: true,

      status: true,

      partner: {
        select: {
          id: true,
          fullName: true,
          phoneNumber: true,
          email: true,
        },
      },
    },
  },
} satisfies Prisma.BusinessRegistrationDocumentSelect;

// ==========================================
// GET ALL DOCUMENTS
// ==========================================

export const getAdminRegistrationDocumentsService =
  async (
    query: GetAdminRegistrationDocumentsQuery,
  ) => {
    const {
      page,
      limit,
      businessId,
      documentType,
      status,
      search,
    } = query;

    const skip = (page - 1) * limit;

    const where: Prisma.BusinessRegistrationDocumentWhereInput = {};

    if (businessId) {
      where.businessId = businessId;
    }

    if (documentType) {
      where.documentType = documentType;
    }

    if (status) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        {
          registrationNumber: {
            contains: search,
            mode: "insensitive",
          },
        },

        {
          registeredName: {
            contains: search,
            mode: "insensitive",
          },
        },

        {
          business: {
            is: {
              legalName: {
                contains: search,
                mode: "insensitive",
              },
            },
          },
        },

        {
          business: {
            is: {
              brandName: {
                contains: search,
                mode: "insensitive",
              },
            },
          },
        },
      ];
    }

    const [
      items,
      total,
      pendingCount,
      underReviewCount,
      verifiedCount,
      rejectedCount,
    ] = await prisma.$transaction([
      prisma.businessRegistrationDocument.findMany({
        where,

        select: adminDocumentSelect,

        orderBy: [
          { submittedAt: "desc" },
          { id: "desc" },
        ],

        skip,

        take: limit,
      }),

      prisma.businessRegistrationDocument.count({
        where,
      }),

      prisma.businessRegistrationDocument.count({
        where: {
          ...where,
          status: "PENDING",
        },
      }),

      prisma.businessRegistrationDocument.count({
        where: {
          ...where,
          status: "UNDER_REVIEW",
        },
      }),

      prisma.businessRegistrationDocument.count({
        where: {
          ...where,
          status: "VERIFIED",
        },
      }),

      prisma.businessRegistrationDocument.count({
        where: {
          ...where,
          status: "REJECTED",
        },
      }),
    ]);

    return {
      summary: {
        pendingCount,
        underReviewCount,
        verifiedCount,
        rejectedCount,
      },

      items,

      pagination: {
        page,
        limit,
        total,

        totalPages: Math.ceil(total / limit),

        hasNextPage: page * limit < total,

        hasPreviousPage: page > 1,
      },
    };
  };

// ==========================================
// GET DOCUMENT DETAILS
// ==========================================

export const getAdminRegistrationDocumentDetailsService =
  async (documentId: string) => {
    const document =
      await prisma.businessRegistrationDocument.findUnique({
        where: {
          id: documentId,
        },

        select: {
          ...adminDocumentSelect,

          documentKey: true,
        },
      });

    if (!document) {
      throw new BusinessRegistrationError(
        "Registration document not found",
        404,
      );
    }

    const {
      documentKey,
      ...details
    } = document;

    const documentUrl =
      await getRegistrationPdfUrl(documentKey);

    return {
      ...details,

      documentUrl,

      documentUrlExpiresIn: 300,
    };
  };

// ==========================================
// REVIEW REGISTRATION DOCUMENT
// ==========================================

export const reviewRegistrationDocumentService =
  async (
    documentId: string,
    adminId: string | null,
    input: ReviewRegistrationDocumentInput,
  ) => {
    return prisma.$transaction(
      async (tx) => {
        // Fetch current document

        const document =
          await tx.businessRegistrationDocument.findUnique({
            where: {
              id: documentId,
            },

            include: {
              business: {
                select: {
                  id: true,
                  constitution: true,
                  registrationType: true,
                  registrationNumber: true,
                },
              },
            },
          });

        if (!document) {
          throw new BusinessRegistrationError(
            "Registration document not found",
            404,
          );
        }

        // Validate status

        if (
          document.status !== "PENDING" &&
          document.status !== "UNDER_REVIEW"
        ) {
          throw new BusinessRegistrationError(
            "Document has already been reviewed",
            409,
          );
        }

        const isMcaDocument =
          document.documentType === "CIN" ||
          document.documentType === "LLPIN";

        // Prevent outdated MCA submissions from being approved

        if (
          isMcaDocument &&
          (
            document.business.registrationType !==
              document.documentType ||

            document.business.registrationNumber !==
              document.registrationNumber
          )
        ) {
          throw new BusinessRegistrationError(
            "Business registration details have changed",
            409,
          );
        }

        const now = new Date();

        let updateData:
          Prisma.BusinessRegistrationDocumentUpdateManyMutationInput;

        // ======================================
        // UNDER REVIEW
        // ======================================

        if (input.status === "UNDER_REVIEW") {
          updateData = {
            status: "UNDER_REVIEW",

            adminNote: input.adminNote ?? null,
          };
        }

        // ======================================
        // VERIFIED
        // ======================================

        else if (input.status === "VERIFIED") {
          if (isMcaDocument && !input.companyStatus) {
            throw new BusinessRegistrationError(
              "Company status is required for MCA verification",
            );
          }

          if (
            isMcaDocument &&
            input.companyStatus?.trim().toLowerCase() !==
              "active"
          ) {
            throw new BusinessRegistrationError(
              "Only active companies can be verified",
            );
          }

          if (
            document.documentType === "UDYAM" &&
            !input.enterpriseType
          ) {
            throw new BusinessRegistrationError(
              "Enterprise type is required for Udyam verification",
            );
          }

          const verificationDetails: Prisma.InputJsonObject = {
            isNameMatched: input.isNameMatched,

            companyStatus:
              input.companyStatus ?? null,

            registrar:
              input.registrar ?? null,

            directorsOrPartners:
              input.directorsOrPartners ?? [],

            enterpriseType:
              input.enterpriseType ?? null,

            majorActivity:
              input.majorActivity ?? null,

            verificationMethod: "MANUAL",

            verificationSource: isMcaDocument
              ? "MCA"
              : "UDYAM",
          };

          updateData = {
            status: "VERIFIED",

            registeredName:
              input.registeredName,

            registeredAt:
              new Date(input.registeredAt),

            verificationDetails,

            verifiedById: adminId,

            verifiedAt: now,

            rejectionReason: null,

            adminNote: input.adminNote ?? null,
          };
        }

        // ======================================
        // REJECTED
        // ======================================

        else {
          updateData = {
            status: "REJECTED",

            rejectionReason:
              input.rejectionReason,

            verifiedById: adminId,

            verifiedAt: null,

            adminNote: input.adminNote ?? null,
          };
        }

        // Update document

        const updated =
          await tx.businessRegistrationDocument.updateMany({
            where: {
              id: documentId,

              status: {
                in: [
                  "PENDING",
                  "UNDER_REVIEW",
                ],
              },
            },

            data: updateData,
          });

        if (updated.count !== 1) {
          throw new BusinessRegistrationError(
            "Document status has changed",
            409,
          );
        }

        // ======================================
        // Supply a legal name for non-GST agreements after manual review.
        if (input.status === "VERIFIED" && ["CIN", "UDYAM"].includes(document.documentType)) {
          await tx.businessDetails.updateMany({
            where: { id: document.businessId, gstVerificationStatus: { not: "VERIFIED" }, legalName: null },
            data: { legalName: input.registeredName },
          });
        }

        // SYNCHRONIZE MCA VERIFICATION
        // ======================================

        if (isMcaDocument) {
          if (input.status === "VERIFIED") {
            await tx.businessDetails.update({
              where: {
                id: document.businessId,
              },

              data: {
                registrationNumber:
                  document.registrationNumber,

                incorporationDate:
                  new Date(input.registeredAt),

                companyStatus:
                  input.companyStatus,

                directorsOrPartners:
                  input.directorsOrPartners ?? [],

                isMcaNameMatched:
                  input.isNameMatched,

                mcaVerificationStatus:
                  "VERIFIED",

                mcaVerifiedAt: now,
              },
            });
          }

          else if (input.status === "REJECTED") {
            await tx.businessDetails.update({
              where: {
                id: document.businessId,
              },

              data: {
                mcaVerificationStatus: "REJECTED",

                mcaVerifiedAt: null,

                isMcaNameMatched: null,
              },
            });
          }

          else {
            await tx.businessDetails.update({
              where: {
                id: document.businessId,
              },

              data: {
                mcaVerificationStatus:
                  "UNDER_REVIEW",
              },
            });
          }
        }

        // Return updated document

        return tx.businessRegistrationDocument.findUniqueOrThrow({
          where: {
            id: documentId,
          },

          select: adminDocumentSelect,
        });
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,

        maxWait: 5000,

        timeout: 15000,
      },
    );
  };