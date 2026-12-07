import { Request, Response } from "express";

import {
  EventDurationType,
  Prisma,
} from "@prisma/client";

import {
  createEventCategoryService,
  getAllEventCategoriesService,
  getEventCategoryByIdService,
  updateEventCategoryService,
  deleteEventCategoryService,
  CategoryServiceError,
} from "./event-category.service";

import {
  validateCategoryInput,
  CategoryValidationError,
} from "./event-category.validation";

import {
  CreateEventCategoryInput,
  UpdateEventCategoryInput,
} from "./event-category.types";

import imagekit from "../../../utils/imagekit";

/* ==========================================================
   UPLOADED IMAGE TYPE
========================================================== */

interface CategoryUploadedImage {
  name?: string;
  originalname?: string;
  mimetype: string;
  size: number;
  buffer?: Buffer;
  data?: Buffer;
  truncated?: boolean;
}

/* ==========================================================
   ERROR HANDLER
========================================================== */

const handleError = (
  error: unknown,
  res: Response
) => {
  if (
    error instanceof CategoryServiceError ||
    error instanceof CategoryValidationError
  ) {
    return res
      .status(
        error instanceof CategoryServiceError
          ? error.statusCode
          : 400
      )
      .json({
        success: false,
        message: error.message,
      });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Category already exists",
      });
    }

    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    if (error.code === "P2003") {
      return res.status(409).json({
        success: false,
        message:
          "Category is referenced by another record",
      });
    }
  }

  console.error("[EVENT CATEGORY ERROR]", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
};

/* ==========================================================
   GET UPLOADED CATEGORY IMAGE
   Same approach as Gift Controller
========================================================== */

const getCategoryImage = (
  req: Request
): CategoryUploadedImage | undefined => {

  const files = req.files as
    | Record<
        string,
        CategoryUploadedImage | CategoryUploadedImage[]
      >
    | undefined;

  if (!files?.image) {
    return undefined;
  }

  if (Array.isArray(files.image)) {
    if (files.image.length !== 1) {
      throw new CategoryValidationError(
        "Only one category image is allowed"
      );
    }

    return files.image[0];
  }

  return files.image;
};

/* ==========================================================
   UPLOAD CATEGORY IMAGE TO IMAGEKIT
========================================================== */

const uploadCategoryImage = async (
  image: CategoryUploadedImage
) => {

  // ==========================================
  // IMAGE TYPE VALIDATION
  // ==========================================

  const allowedMimeTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/jpg",
    "image/gif",
  ];

  if (!allowedMimeTypes.includes(image.mimetype)) {
    throw new CategoryValidationError(
      "Only jpg, jpeg, png, webp and gif are allowed."
    );
  }

  // ==========================================
  // IMAGE SIZE VALIDATION
  // ==========================================

  if (
    image.truncated ||
    image.size > 5 * 1024 * 1024
  ) {
    throw new CategoryValidationError(
      "Image size must not exceed 5 MB."
    );
  }

  // ==========================================
  // IMAGE BUFFER
  // ==========================================

  const fileBuffer = image.buffer || image.data;

  if (
    !Buffer.isBuffer(fileBuffer) ||
    fileBuffer.length === 0
  ) {
    throw new CategoryValidationError(
      "Invalid category image."
    );
  }

  if (fileBuffer.length > 5 * 1024 * 1024) {
    throw new CategoryValidationError(
      "Image size must not exceed 5 MB."
    );
  }

  const originalName =
    image.name ||
    image.originalname ||
    "category-image";

  const safeFileName = originalName.replace(
    /[^a-zA-Z0-9._-]/g,
    "_"
  );

  // ==========================================
  // IMAGEKIT UPLOAD
  // ==========================================

  try {
    const uploadResponse = await imagekit.upload({
      file: fileBuffer,

      fileName: `${Date.now()}-${safeFileName}`,

      folder: "/event-categories",

      useUniqueFileName: true,
    });

    console.log("[CATEGORY IMAGE] Upload successful:", {
      fileId: uploadResponse.fileId,
      imageUrl: uploadResponse.url,
    });

    return uploadResponse;

  } catch (error) {
    console.error(
      "[CATEGORY IMAGE] Upload failed:",
      error
    );

    throw new CategoryServiceError(
      "Failed to upload category image",
      502
    );
  }
};

/* ==========================================================
   CLEANUP IMAGE IF DATABASE OPERATION FAILS
========================================================== */

const cleanupCategoryImage = async (
  fileId?: string
) => {
  if (!fileId) return;

  try {
    await imagekit.deleteFile(fileId);
  } catch (error) {
    console.error(
      "[CATEGORY IMAGE] Cleanup failed:",
      error
    );
  }
};

/* ==========================================================
   CREATE CATEGORY
========================================================== */

export const createEventCategoryController = async (
  req: Request,
  res: Response
) => {

  let uploadedFileId: string | undefined;

  try {
    // ==========================================
    // STEP 1 - GET IMAGE
    // ==========================================

    const image = getCategoryImage(req);

    // ==========================================
    // STEP 2 - VALIDATE BODY
    // ==========================================

    const data = validateCategoryInput(
      req.body ?? {},
      false,
      Boolean(image)
    ) as CreateEventCategoryInput;

    // ==========================================
    // STEP 3 - UPLOAD IMAGE
    // ==========================================

    if (image) {
      const uploadResponse =
        await uploadCategoryImage(image);

      uploadedFileId = uploadResponse.fileId;

      data.imageUrl = uploadResponse.url;
    }

    // ==========================================
    // STEP 4 - CREATE CATEGORY
    // ==========================================

    const category =
      await createEventCategoryService(data);

    // Database creation succeeded.
    uploadedFileId = undefined;

    // ==========================================
    // STEP 5 - RETURN RESPONSE
    // ==========================================

    return res.status(201).json({
      success: true,
      message: "Event category created successfully",
      data: category,
    });

  } catch (error) {
    await cleanupCategoryImage(uploadedFileId);

    return handleError(error, res);
  }
};

/* ==========================================================
   GET ALL CATEGORIES
========================================================== */

export const getAllEventCategoriesController = async (
  req: Request,
  res: Response
) => {
  try {
    const rawPage = req.query.page ?? "1";
    const rawLimit = req.query.limit ?? "20";

    const page = Number(rawPage);
    const limit = Number(rawLimit);

    // ==========================================
    // PAGINATION VALIDATION
    // ==========================================

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters",
      });
    }

    // ==========================================
    // SEARCH
    // ==========================================

    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : undefined;

    if (search && search.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Search must not exceed 100 characters",
      });
    }

    // ==========================================
    // EVENT DURATION FILTER
    // ==========================================

    const duration = req.query.eventDurationType;

    if (
      duration !== undefined &&
      !Object.values(EventDurationType).includes(
        duration as EventDurationType
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid eventDurationType",
      });
    }

    // ==========================================
    // ACTIVE STATUS FILTER
    // ==========================================

    const activeQuery = req.query.isActive;

    if (
      activeQuery !== undefined &&
      activeQuery !== "true" &&
      activeQuery !== "false"
    ) {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false",
      });
    }

    // ==========================================
    // FETCH CATEGORIES
    // ==========================================

    const result =
      await getAllEventCategoriesService({
        page,
        limit,
        search,

        eventDurationType:
          duration as EventDurationType | undefined,

        isActive:
          activeQuery === undefined
            ? undefined
            : activeQuery === "true",
      });

    return res.status(200).json({
      success: true,
      message: "Event categories fetched successfully",
      data: result.categories,
      pagination: result.pagination,
    });

  } catch (error) {
    return handleError(error, res);
  }
};

/* ==========================================================
   GET CATEGORY BY ID
========================================================== */

export const getEventCategoryByIdController = async (
  req: Request,
  res: Response
) => {
  try {
    const categoryId = req.params.categoryId;

    if (
      typeof categoryId !== "string" ||
      !categoryId.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Category ID is required",
      });
    }

    const category =
      await getEventCategoryByIdService(categoryId);

    return res.status(200).json({
      success: true,
      message: "Event category fetched successfully",
      data: category,
    });

  } catch (error) {
    return handleError(error, res);
  }
};

/* ==========================================================
   UPDATE CATEGORY
========================================================== */

export const updateEventCategoryController = async (
  req: Request,
  res: Response
) => {

  let uploadedFileId: string | undefined;

  try {
    // ==========================================
    // STEP 1 - CATEGORY ID
    // ==========================================

    const categoryId = req.params.categoryId;

    if (
      typeof categoryId !== "string" ||
      !categoryId.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Category ID is required",
      });
    }

    // ==========================================
    // STEP 2 - GET OPTIONAL IMAGE
    // ==========================================

    const image = getCategoryImage(req);

    // ==========================================
    // STEP 3 - VALIDATE BODY
    // ==========================================

    const data = validateCategoryInput(
      req.body ?? {},
      true,
      Boolean(image)
    ) as UpdateEventCategoryInput;

    // ==========================================
    // STEP 4 - UPLOAD NEW IMAGE
    // ==========================================

    if (image) {
      const uploadResponse =
        await uploadCategoryImage(image);

      uploadedFileId = uploadResponse.fileId;

      data.imageUrl = uploadResponse.url;
    }

    // If no image is selected,
    // imageUrl remains undefined.

    // ==========================================
    // STEP 5 - UPDATE CATEGORY
    // ==========================================

    const category =
      await updateEventCategoryService(
        categoryId,
        data
      );

    // Database update succeeded.
    uploadedFileId = undefined;

    // ==========================================
    // STEP 6 - RETURN RESPONSE
    // ==========================================

    return res.status(200).json({
      success: true,
      message: "Event category updated successfully",
      data: category,
    });

  } catch (error) {
    await cleanupCategoryImage(uploadedFileId);

    return handleError(error, res);
  }
};

/* ==========================================================
   DELETE CATEGORY
========================================================== */

export const deleteEventCategoryController = async (
  req: Request,
  res: Response
) => {
  try {
    const categoryId = req.params.categoryId;

    if (
      typeof categoryId !== "string" ||
      !categoryId.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Category ID is required",
      });
    }

    const result =
      await deleteEventCategoryService(categoryId);

    return res.status(200).json({
      success: true,
      message: result.message,
    });

  } catch (error) {
    return handleError(error, res);
  }
};