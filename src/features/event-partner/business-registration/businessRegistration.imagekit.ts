import type { Request } from "express";
import type { UploadedFile } from "express-fileupload";

import { randomUUID } from "crypto";
import { readFile, stat } from "fs/promises";

import imagekit from "../../../utils/imagekit";

import {
  BusinessRegistrationError,
  UploadedRegistrationDocument,
} from "./businessRegistration.types";

// ==========================================
// FILE CONFIGURATION
// ==========================================

const MAX_DOCUMENT_SIZE = 5 * 1024 * 1024;

// ==========================================
// GET SINGLE PDF FILE
// ==========================================

export const getRegistrationPdf = (
  req: Request,
): UploadedFile => {
  const file = req.files?.document;

  if (!file) {
    throw new BusinessRegistrationError(
      "Registration PDF document is required",
    );
  }

  if (
    Array.isArray(file) ||
    Object.keys(req.files ?? {}).length !== 1
  ) {
    throw new BusinessRegistrationError(
      "Only one PDF document is allowed",
    );
  }

  if (file.truncated || file.size > MAX_DOCUMENT_SIZE) {
    throw new BusinessRegistrationError(
      "PDF document must not exceed 5 MB",
      413,
    );
  }

  if (file.size <= 0) {
    throw new BusinessRegistrationError(
      "Empty PDF document is not allowed",
    );
  }

  if (
    file.mimetype !== "application/pdf" ||
    !file.name.toLowerCase().endsWith(".pdf")
  ) {
    throw new BusinessRegistrationError(
      "Only PDF documents are allowed",
      415,
    );
  }

  return file;
};

// ==========================================
// UPLOAD PRIVATE PDF
// ==========================================

export const uploadRegistrationPdf = async (
  file: UploadedFile,
  businessId: string,
  documentType: string,
): Promise<UploadedRegistrationDocument> => {

  if (file.tempFilePath) {
    const fileStat = await stat(file.tempFilePath);

    if (fileStat.size > MAX_DOCUMENT_SIZE) {
      throw new BusinessRegistrationError(
        "PDF document must not exceed 5 MB",
        413,
      );
    }
  }

  const buffer = file.tempFilePath
    ? await readFile(file.tempFilePath)
    : file.data;

  if (
    buffer.length <= 0 ||
    buffer.length > MAX_DOCUMENT_SIZE
  ) {
    throw new BusinessRegistrationError(
      "Invalid PDF document size",
    );
  }

  // Validate PDF signature

  if (
    buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
  ) {
    throw new BusinessRegistrationError(
      "Invalid PDF document",
      415,
    );
  }

  const safeName = file.name
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 200);

  const upload = await imagekit.upload({
    file: buffer,

    fileName: `${randomUUID()}.pdf`,

    folder:
      `/event-partner/business-registration/${businessId}/${documentType.toLowerCase()}`,

    isPrivateFile: true,

    useUniqueFileName: true,
  });

  return {
    // Store ImageKit file ID, not a public URL

    documentKey: upload.fileId,

    documentName: safeName,

    documentSize: buffer.length,
  };
};

// ==========================================
// GET PRIVATE SIGNED PDF URL
// ==========================================

export const getRegistrationPdfUrl = async (
  documentKey: string,
) => {
  const file = await imagekit.getFileDetails(
    documentKey,
  );

  return imagekit.url({
    path: file.filePath,

    signed: true,

    expireSeconds: 300,
  });
};

// ==========================================
// DELETE PRIVATE PDF
// ==========================================

export const deleteRegistrationPdf = async (
  documentKey: string,
) => {
  try {
    await imagekit.deleteFile(documentKey);
  } catch (error) {
    console.error(
      "[REGISTRATION PDF] Cleanup failed:",
      documentKey,
      error,
    );
  }
};