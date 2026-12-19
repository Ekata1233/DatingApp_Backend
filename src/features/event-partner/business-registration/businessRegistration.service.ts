import { Prisma } from "@prisma/client";

import type { UploadedFile } from "express-fileupload";

import { prisma } from "../../../prisma/prismaClient";

import { advanceToBusinessDetails } from "../onboarding/organizer/organizer-eligibility";

import {
  BusinessRegistrationError,
  RegistrationOrganizer,
  SubmitRegistrationDocumentInput,
  GetRegistrationDocumentsQuery,
} from "./businessRegistration.types";

import {
  uploadRegistrationPdf,
  deleteRegistrationPdf,
  getRegistrationPdfUrl,
} from "./businessRegistration.imagekit";

// ==========================================
// DOCUMENT RESPONSE SELECT
// ==========================================

export const registrationDocumentSelect = {
  id: true,
  businessId: true,
  documentType: true,
  registrationNumber: true,
  documentName: true,
  documentSize: true,
  registeredName: true,
  registeredAt: true,
  status: true,
  verificationDetails: true,
  verifiedAt: true,
  rejectionReason: true,
  submittedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BusinessRegistrationDocumentSelect;

// ==========================================
// VALIDATE BUSINESS OWNERSHIP
// ==========================================

const validateBusinessOwnership = async (
  organizer: RegistrationOrganizer,
) => {
  const business = await prisma.businessDetails.findFirst({
    where: {
      id: organizer.businessId,
      partnerId: organizer.partnerId,
    },

    select: {
      id: true,
      constitution: true,
      status: true,
    },
  });

  if (!business) {
    throw new BusinessRegistrationError(
      "Organizer business not found",
      404,
    );
  }

  if (
    business.status === "SUSPENDED" ||
    business.status === "TERMINATED"
  ) {
    throw new BusinessRegistrationError(
      "Business account is unavailable",
      403,
    );
  }

  return business;
};

// ==========================================
// VALIDATE DOCUMENT TYPE
// ==========================================

const validateDocumentType = (
  constitution: string | null,
  documentType: string,
) => {
  if (documentType === "CIN") {
    const allowedConstitutions = [
      "PRIVATE_LIMITED",
      "PUBLIC_LIMITED",
      "ONE_PERSON_COMPANY",
    ];

    if (
      constitution !== null &&
      !allowedConstitutions.includes(constitution)
    ) {
      throw new BusinessRegistrationError(
        "CIN is not applicable to this business constitution",
      );
    }
  }

  if (
    documentType === "LLPIN" &&
    constitution !== "LLP"
  ) {
    throw new BusinessRegistrationError(
      "LLPIN is applicable only to LLP businesses",
    );
  }
};

// ==========================================
// SUBMIT REGISTRATION DOCUMENT
// ==========================================

export const submitRegistrationDocumentService = async (
  organizer: RegistrationOrganizer,
  input: SubmitRegistrationDocumentInput,
  file: UploadedFile,
) => {
  const business = await validateBusinessOwnership(
    organizer,
  );

  validateDocumentType(
    business.constitution,
    input.documentType,
  );

  const where = {
    businessId_documentType: {
      businessId: organizer.businessId,
      documentType: input.documentType,
    },
  };

  // Check existing submission

  const existing =
    await prisma.businessRegistrationDocument.findUnique({
      where,
    });

  if (
    existing &&
    existing.status !== "REJECTED"
  ) {
    throw new BusinessRegistrationError(
      `Document is already ${existing.status.toLowerCase()}`,
      409,
    );
  }

  // Upload private PDF

  const uploaded = await uploadRegistrationPdf(
    file,
    organizer.businessId,
    input.documentType,
  );

  // Save registration document

  const result = await prisma.$transaction(
    async (tx) => {
      const currentBusiness =
        await tx.businessDetails.findFirst({
          where: {
            id: organizer.businessId,
            partnerId: organizer.partnerId,
          },

          select: {
            constitution: true,
            status: true,
          },
        });

      if (
        !currentBusiness ||
        currentBusiness.status === "SUSPENDED" ||
        currentBusiness.status === "TERMINATED"
      ) {
        throw new BusinessRegistrationError(
          "Business is unavailable",
          403,
        );
      }

      validateDocumentType(
        currentBusiness.constitution,
        input.documentType,
      );

      const current =
        await tx.businessRegistrationDocument.findUnique({
          where,
        });

      if (
        current &&
        current.status !== "REJECTED"
      ) {
        throw new BusinessRegistrationError(
          "Document cannot be resubmitted",
          409,
        );
      }

      let documentId: string;

      if (current) {
        // Resubmit rejected document

        const updated =
          await tx.businessRegistrationDocument.updateMany({
            where: {
              id: current.id,
              status: "REJECTED",
            },

            data: {
              registrationNumber:
                input.registrationNumber,

              ...uploaded,

              status: "PENDING",

              registeredName: null,
              registeredAt: null,
              verifiedById: null,
              verifiedAt: null,
              rejectionReason: null,
              adminNote: null,

              verificationDetails: Prisma.DbNull,

              submittedAt: new Date(),
            },
          });

        if (updated.count !== 1) {
          throw new BusinessRegistrationError(
            "Document status has changed",
            409,
          );
        }

        documentId = current.id;
      } else {
        // Create new submission

        const created =
          await tx.businessRegistrationDocument.create({
            data: {
              businessId: organizer.businessId,

              documentType: input.documentType,

              registrationNumber:
                input.registrationNumber,

              ...uploaded,

              status: "PENDING",
            },
          });

        documentId = created.id;
      }

      if (input.documentType === "CIN" || input.documentType === "UDYAM") {
        await tx.businessDetails.updateMany(
          advanceToBusinessDetails(organizer.partnerId, organizer.businessId),
        );
      }

      // Synchronize existing MCA verification

      if (
        input.documentType === "CIN" ||
        input.documentType === "LLPIN"
      ) {
        await tx.businessDetails.update({
          where: {
            id: organizer.businessId,
          },

          data: {
            registrationType: input.documentType,

            registrationNumber:
              input.registrationNumber,

            mcaVerificationStatus: "UNDER_REVIEW",

            mcaVerifiedAt: null,

            incorporationDate: null,

            companyStatus: null,

            directorsOrPartners: Prisma.DbNull,

            isMcaNameMatched: null,

            businessConfirmedAt: input.documentType === "CIN" ? new Date() : null,
          },
        });
      } else if (input.documentType === "UDYAM") {
        await tx.businessDetails.update({
          where: { id: organizer.businessId, partnerId: organizer.partnerId },
          data: { businessConfirmedAt: new Date() },
        });
      }

      const document =
        await tx.businessRegistrationDocument.findUniqueOrThrow({
          where: {
            id: documentId,
          },

          select: registrationDocumentSelect,
        });

      return {
        document,

        isCreated: !current,

        previousDocumentKey:
          current?.documentKey ?? null,
      };
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.Serializable,

      maxWait: 5000,

      timeout: 15000,
    },
  ).catch(async (error: unknown) => {
    // Check whether uploaded file is referenced before cleanup.

    try {
      const saved =
        await prisma.businessRegistrationDocument.findFirst({
          where: {
            documentKey: uploaded.documentKey,
          },

          select: {
            id: true,
          },
        });

      if (!saved) {
        await deleteRegistrationPdf(
          uploaded.documentKey,
        );
      }
    } catch (cleanupError) {
      console.error(
        "[REGISTRATION] Upload cleanup deferred:",
        cleanupError,
      );
    }

    throw error;
  });

  // Delete old PDF after successful resubmission

  if (
    result.previousDocumentKey &&
    result.previousDocumentKey !== uploaded.documentKey
  ) {
    await deleteRegistrationPdf(
      result.previousDocumentKey,
    );
  }

  return {
    isCreated: result.isCreated,

    document: result.document,
  };
};

// ==========================================
// GET ALL ORGANIZER DOCUMENTS
// ==========================================

export const getRegistrationDocumentsService = async (
  organizer: RegistrationOrganizer,
  query: GetRegistrationDocumentsQuery,
) => {
  await validateBusinessOwnership(organizer);

  const {
    page,
    limit,
    documentType,
    status,
  } = query;

  const skip = (page - 1) * limit;

  const where: Prisma.BusinessRegistrationDocumentWhereInput = {
    businessId: organizer.businessId,
  };

  if (documentType) {
    where.documentType = documentType;
  }

  if (status) {
    where.status = status;
  }

  const [items, total] = await prisma.$transaction([
    prisma.businessRegistrationDocument.findMany({
      where,

      select: registrationDocumentSelect,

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
  ]);

  return {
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

export const getRegistrationDocumentDetailsService = async (
  organizer: RegistrationOrganizer,
  documentId: string,
) => {
  await validateBusinessOwnership(organizer);

  const document =
    await prisma.businessRegistrationDocument.findFirst({
      where: {
        id: documentId,
        businessId: organizer.businessId,
      },

      select: {
        ...registrationDocumentSelect,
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

  const documentUrl = await getRegistrationPdfUrl(
    documentKey,
  );

  return {
    ...details,
    documentUrl,
    documentUrlExpiresIn: 300,
  };
};
