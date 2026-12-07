import { EventDurationType } from "@prisma/client";

import {
  CreateEventCategoryInput,
  UpdateEventCategoryInput,
} from "./event-category.types";

const DURATION_TYPES = Object.values(EventDurationType);

/* ==========================================================
   VALIDATION ERROR
========================================================== */

export class CategoryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CategoryValidationError";
  }
}

/* ==========================================================
   NORMALIZE CATEGORY VALUE
========================================================== */

export const normalizeCategoryValue = (value: string) => {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
};

/* ==========================================================
   CHECK OBJECT
========================================================== */

const isPlainObject = (
  value: unknown
): value is Record<string, unknown> => {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
};

/* ==========================================================
   ALLOWED FIELDS
========================================================== */

const categoryTextFields = ["description"] as const;

const allowedFields = [
  "label",
  "value",
  "eventDurationType",
  "icon",
  "sortOrder",
  "isActive",
  ...categoryTextFields,
];

/* ==========================================================
   VALIDATE CATEGORY INPUT
========================================================== */

export const validateCategoryInput = (
  body: unknown,
  isUpdate = false,
  hasImage = false
): CreateEventCategoryInput | UpdateEventCategoryInput => {

  // ==========================================
  // VALIDATE REQUEST BODY
  // ==========================================

  if (!isPlainObject(body)) {
    throw new CategoryValidationError(
      "Request body must be an object"
    );
  }

  // ==========================================
  // UNKNOWN FIELDS
  // ==========================================

  const unknownFields = Object.keys(body).filter(
    (field) => !allowedFields.includes(field)
  );

  if (unknownFields.length) {
    throw new CategoryValidationError(
      `Unknown fields: ${unknownFields.join(", ")}`
    );
  }

  // ==========================================
  // EMPTY UPDATE VALIDATION
  // ==========================================

  if (
    isUpdate &&
    Object.keys(body).length === 0 &&
    !hasImage
  ) {
    throw new CategoryValidationError(
      "At least one field or image is required"
    );
  }

  const result: Record<string, unknown> = {};

  // ==========================================
  // TEXT FIELDS
  // ==========================================

  for (const field of categoryTextFields) {
    const value = body[field];

    if (value === undefined) continue;

    if (value !== null && typeof value !== "string") {
      throw new CategoryValidationError(
        `${field} must be a string or null`
      );
    }

    result[field] =
      typeof value === "string"
        ? value.trim()
        : value;
  }

  // ==========================================
  // LABEL
  // ==========================================

  if (!isUpdate || body.label !== undefined) {
    if (
      typeof body.label !== "string" ||
      !body.label.trim() ||
      body.label.trim().length > 100
    ) {
      throw new CategoryValidationError(
        "Label must contain 1 to 100 characters"
      );
    }

    result.label = body.label.trim();
  }

  // ==========================================
  // VALUE
  // ==========================================

  if (!isUpdate || body.value !== undefined) {
    if (
      typeof body.value !== "string" ||
      !body.value.trim()
    ) {
      throw new CategoryValidationError(
        "Valid category value is required"
      );
    }

    const value = normalizeCategoryValue(body.value);

    if (!value || value.length > 100) {
      throw new CategoryValidationError(
        "Invalid category value"
      );
    }

    result.value = value;
  }

  // ==========================================
  // EVENT DURATION TYPE
  // ==========================================

  if (
    !isUpdate ||
    body.eventDurationType !== undefined
  ) {
    if (
      !DURATION_TYPES.includes(
        body.eventDurationType as EventDurationType
      )
    ) {
      throw new CategoryValidationError(
        `eventDurationType must be ${DURATION_TYPES.join(", ")}`
      );
    }

    result.eventDurationType = body.eventDurationType;
  }

  // ==========================================
  // ICON
  // ==========================================

  if (body.icon !== undefined) {
    if (
      body.icon !== null &&
      (
        typeof body.icon !== "string" ||
        body.icon.length > 500
      )
    ) {
      throw new CategoryValidationError(
        "Icon must be a string or null"
      );
    }

    result.icon = body.icon;
  }

  // ==========================================
  // SORT ORDER
  // ==========================================

  if (body.sortOrder !== undefined) {
    const rawSortOrder = body.sortOrder;

    const sortOrder =
      typeof rawSortOrder === "string" &&
      /^\d+$/.test(rawSortOrder.trim())
        ? Number(rawSortOrder.trim())
        : rawSortOrder;

    if (
      typeof sortOrder !== "number" ||
      !Number.isSafeInteger(sortOrder) ||
      sortOrder < 0 ||
      sortOrder > 2147483647
    ) {
      throw new CategoryValidationError(
        "sortOrder must be a non-negative integer"
      );
    }

    result.sortOrder = sortOrder;
  }

  // ==========================================
  // IS ACTIVE
  // ==========================================

  if (body.isActive !== undefined) {
    let isActive = body.isActive;

    if (typeof isActive === "string") {
      const value = isActive.trim().toLowerCase();

      if (value === "true") {
        isActive = true;
      } else if (value === "false") {
        isActive = false;
      }
    }

    if (typeof isActive !== "boolean") {
      throw new CategoryValidationError(
        "isActive must be boolean"
      );
    }

    result.isActive = isActive;
  }

  // ==========================================
  // RETURN VALIDATED DATA
  // ==========================================

  return result as unknown as
    | CreateEventCategoryInput
    | UpdateEventCategoryInput;
};