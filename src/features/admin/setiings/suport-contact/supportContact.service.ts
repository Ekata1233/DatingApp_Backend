import { Prisma } from "@prisma/client";

import {
  CreateSupportContactInput,
  UpdateSupportContactInput,
  GetSupportContactsInput,
  SupportContactError,
} from "./supportContact.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// HANDLE PRISMA ERRORS
// ==========================================

const handlePrismaError = (error: unknown): never => {
  if (
    error instanceof
    Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === "P2002") {
      throw new SupportContactError(
        "Support contact already exists for this type",
        409,
      );
    }

    if (error.code === "P2025") {
      throw new SupportContactError(
        "Support contact not found",
        404,
      );
    }
  }

  throw error;
};

// ==========================================
// CREATE SUPPORT CONTACT
// ==========================================

export const createSupportContactService = async (
  input: CreateSupportContactInput,
) => {
  const existingContact =
    await prisma.partnerSupportContact.findUnique({
      where: {
        type: input.type,
      },
    });

  if (existingContact) {
    throw new SupportContactError(
      "Support contact already exists for this type. Please update the existing contact.",
      409,
    );
  }

  try {
    const contact =
      await prisma.partnerSupportContact.create({
        data: {
          type: input.type,
          title: input.title,
          contactName: input.contactName ?? null,
          phoneNumber: input.phoneNumber,
          countryCode: input.countryCode ?? "+91",

          availableDays:
            input.availableDays ?? null,

          availableTime:
            input.availableTime ?? null,

          description: input.description ?? null,

          is24x7: input.is24x7 ?? false,
          isActive: input.isActive ?? true,
          sortOrder: input.sortOrder ?? 0,
        },
      });

    return contact;
  } catch (error) {
    return handlePrismaError(error);
  }
};

// ==========================================
// UPDATE SUPPORT CONTACT
// ==========================================

export const updateSupportContactService = async (
  id: string,
  input: UpdateSupportContactInput,
) => {
  const existingContact =
    await prisma.partnerSupportContact.findUnique({
      where: {
        id,
      },
    });

  if (!existingContact) {
    throw new SupportContactError(
      "Support contact not found",
      404,
    );
  }

  // Check duplicate type if type is changed

  if (
    input.type &&
    input.type !== existingContact.type
  ) {
    const duplicateContact =
      await prisma.partnerSupportContact.findUnique({
        where: {
          type: input.type,
        },
      });

    if (duplicateContact) {
      throw new SupportContactError(
        "Another support contact already exists for this type",
        409,
      );
    }
  }

  try {
    const updatedContact =
      await prisma.partnerSupportContact.update({
        where: {
          id,
        },
        data: input,
      });

    return updatedContact;
  } catch (error) {
    return handlePrismaError(error);
  }
};

// ==========================================
// GET ALL SUPPORT CONTACTS - ADMIN
// ==========================================

export const getAllSupportContactsService = async (
  input: GetSupportContactsInput,
) => {
  const where: Prisma.PartnerSupportContactWhereInput =
    {};

  // Filter by contact type

  if (input.type) {
    where.type = input.type;
  }

  // Filter by active status

  if (input.isActive !== undefined) {
    where.isActive = input.isActive;
  }

  const contacts =
    await prisma.partnerSupportContact.findMany({
      where,

      orderBy: [
        {
          sortOrder: "asc",
        },
        {
          createdAt: "asc",
        },
      ],
    });

  return {
    totalCount: contacts.length,
    contacts,
  };
};