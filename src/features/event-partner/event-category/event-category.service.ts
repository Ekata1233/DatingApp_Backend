import {
  EventDurationType,
  Prisma,
} from "@prisma/client";

import {
  CreateEventCategoryInput,
  UpdateEventCategoryInput,
} from "./event-category.types";

import { prisma } from "../../../prisma/prismaClient";

/* ==========================================================
   SERVICE ERROR
========================================================== */

export class CategoryServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number
  ) {
    super(message);
    this.name = "CategoryServiceError";
  }
}

/* ==========================================================
   CREATE CATEGORY
========================================================== */

export const createEventCategoryService = async (
  data: CreateEventCategoryInput
) => {

  // ==========================================
  // STEP 1 - CHECK DUPLICATE CATEGORY
  // ==========================================

  const existing = await prisma.eventCategory.findUnique({
    where: {
      value_eventDurationType: {
        value: data.value,
        eventDurationType: data.eventDurationType,
      },
    },
  });

  if (existing) {
    throw new CategoryServiceError(
      "Category already exists for this event duration type",
      409
    );
  }

  // ==========================================
  // STEP 2 - CREATE CATEGORY
  // ==========================================

  const category = await prisma.eventCategory.create({
    data: {
      label: data.label,

      value: data.value,

      eventDurationType: data.eventDurationType,

      icon: data.icon ?? null,

      imageUrl: data.imageUrl ?? null,

      description: data.description ?? null,

      sortOrder: data.sortOrder ?? 0,

      isActive: data.isActive ?? true,
    },
  });

  return category;
};

/* ==========================================================
   GET ALL CATEGORIES
========================================================== */

interface GetCategoriesParams {
  page: number;
  limit: number;
  search?: string;
  eventDurationType?: EventDurationType;
  isActive?: boolean;
}

export const getAllEventCategoriesService = async ({
  page,
  limit,
  search,
  eventDurationType,
  isActive,
}: GetCategoriesParams) => {

  // ==========================================
  // PAGINATION
  // ==========================================

  const skip = (page - 1) * limit;

  const where: Prisma.EventCategoryWhereInput = {};

  // ==========================================
  // SEARCH FILTER
  // ==========================================

  if (search) {
    where.OR = [
      {
        label: {
          contains: search,
          mode: "insensitive",
        },
      },
      {
        value: {
          contains: search,
          mode: "insensitive",
        },
      },
    ];
  }

  // ==========================================
  // EVENT DURATION FILTER
  // ==========================================

  if (eventDurationType) {
    where.eventDurationType =
      eventDurationType === EventDurationType.BOTH
        ? EventDurationType.BOTH
        : {
            in: [
              eventDurationType,
              EventDurationType.BOTH,
            ],
          };
  }

  // ==========================================
  // ACTIVE STATUS FILTER
  // ==========================================

  if (isActive !== undefined) {
    where.isActive = isActive;
  }

  // ==========================================
  // FETCH CATEGORIES
  // ==========================================

  const [categories, total] = await prisma.$transaction([
    prisma.eventCategory.findMany({
      where,

      skip,

      take: limit,

      orderBy: [
        { sortOrder: "asc" },
        { createdAt: "desc" },
      ],
    }),

    prisma.eventCategory.count({
      where,
    }),
  ]);

  // ==========================================
  // RETURN RESPONSE
  // ==========================================

  return {
    categories,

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

/* ==========================================================
   GET CATEGORY BY ID
========================================================== */

export const getEventCategoryByIdService = async (
  categoryId: string
) => {

  const category = await prisma.eventCategory.findUnique({
    where: {
      id: categoryId,
    },
  });

  if (!category) {
    throw new CategoryServiceError(
      "Event category not found",
      404
    );
  }

  return category;
};

/* ==========================================================
   UPDATE CATEGORY
========================================================== */

export const updateEventCategoryService = async (
  categoryId: string,
  data: UpdateEventCategoryInput
) => {

  // ==========================================
  // STEP 1 - CHECK CATEGORY EXISTS
  // ==========================================

  const existing =
    await getEventCategoryByIdService(categoryId);

  // ==========================================
  // STEP 2 - RESOLVE VALUE AND DURATION
  // ==========================================

  const value = data.value ?? existing.value;

  const eventDurationType =
    data.eventDurationType ??
    existing.eventDurationType;

  // ==========================================
  // STEP 3 - CHECK DUPLICATE CATEGORY
  // ==========================================

  const duplicate = await prisma.eventCategory.findUnique({
    where: {
      value_eventDurationType: {
        value,
        eventDurationType,
      },
    },
  });

  if (duplicate && duplicate.id !== categoryId) {
    throw new CategoryServiceError(
      "Another category already exists with this value and duration",
      409
    );
  }

  // ==========================================
  // STEP 4 - PREPARE UPDATE DATA
  // ==========================================

  const updateData: Prisma.EventCategoryUpdateInput = {};

  if (data.label !== undefined) {
    updateData.label = data.label;
  }

  if (data.value !== undefined) {
    updateData.value = data.value;
  }

  if (data.eventDurationType !== undefined) {
    updateData.eventDurationType =
      data.eventDurationType;
  }

  if (data.icon !== undefined) {
    updateData.icon = data.icon;
  }

  if (data.description !== undefined) {
    updateData.description = data.description;
  }

  if (data.sortOrder !== undefined) {
    updateData.sortOrder = data.sortOrder;
  }

  if (data.isActive !== undefined) {
    updateData.isActive = data.isActive;
  }

  // ==========================================
  // OPTIONAL IMAGE UPDATE
  // ==========================================

  if (data.imageUrl !== undefined) {
    updateData.imageUrl = data.imageUrl;
  }

  // ==========================================
  // STEP 5 - UPDATE CATEGORY
  // ==========================================

  const category = await prisma.eventCategory.update({
    where: {
      id: categoryId,
    },

    data: updateData,
  });

  return category;
};

/* ==========================================================
   DELETE CATEGORY
========================================================== */

export const deleteEventCategoryService = async (
  categoryId: string
) => {

  // ==========================================
  // STEP 1 - CHECK CATEGORY EXISTS
  // ==========================================

  await getEventCategoryByIdService(categoryId);

  // ==========================================
  // STEP 2 - CHECK CATEGORY USAGE
  // ==========================================

  const usedCount = await prisma.yourEvents.count({
    where: {
      categories: {
        some: {
          id: categoryId,
        },
      },
    },
  });

  if (usedCount > 0) {
    throw new CategoryServiceError(
      "Cannot delete this category because it is used by existing events. Deactivate it instead.",
      409
    );
  }

  // ==========================================
  // STEP 3 - DELETE CATEGORY
  // ==========================================

  await prisma.eventCategory.delete({
    where: {
      id: categoryId,
    },
  });

  return {
    message: "Event category deleted successfully",
  };
};