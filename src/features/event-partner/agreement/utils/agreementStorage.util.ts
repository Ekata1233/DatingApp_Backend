import ImageKit from "imagekit";
import { createHash } from "crypto";

import {
  AgreementError,
  AgreementUploadResult,
} from "../agreement.types";

// ==========================================
// IMAGEKIT CONFIGURATION
// ==========================================

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY!,

  privateKey: process.env.IMAGEKIT_PRIVATE_KEY!,

  urlEndpoint: process.env.IMAGEKIT_AGREEMENT_URL_ENDPOINT!,
});

// ==========================================
// GENERATE DOCUMENT HASH
// ==========================================

export const generateDocumentHash = (
  buffer: Buffer,
): string => {
  return createHash("sha256")
    .update(buffer)
    .digest("hex");
};

// ==========================================
// VALIDATE PDF HEADER
// ==========================================

export const validatePdfBuffer = (
  buffer: Buffer,
): void => {
  if (
    !buffer ||
    buffer.length < 5 ||
    buffer.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new AgreementError(
      "Invalid PDF document",
      400,
    );
  }
};

// ==========================================
// UPLOAD PRIVATE AGREEMENT PDF
// ==========================================

export const uploadAgreementPdf = async (
  buffer: Buffer,
  businessId: string,
  fileName: string,
): Promise<AgreementUploadResult> => {
  validatePdfBuffer(buffer);

  const result = await imagekit.upload({
    file: buffer,

    fileName,

    folder:
      `/partner-agreements/${businessId}`,

    useUniqueFileName: true,

    isPrivateFile: true,
  });

  return {
    fileId: result.fileId,
    url: result.url,
    hash: generateDocumentHash(buffer),
  };
};

// ==========================================
// GENERATE TEMPORARY SIGNED PDF URL
// ==========================================

export const getAgreementSignedUrl = (
  fileUrl: string,
): string => {
  if (!fileUrl?.trim()) {
    throw new AgreementError(
      "Agreement PDF URL is required",
      400,
    );
  }

  const cleanUrl = new URL(fileUrl);

  cleanUrl.search = "";
  cleanUrl.hash = "";

  const signedUrl = imagekit.url({
    src: cleanUrl.toString(),

    signed: true,

    expireSeconds: 300,
  });

  console.log(
    "Agreement ImageKit Endpoint:",
    process.env.IMAGEKIT_AGREEMENT_URL_ENDPOINT,
  );

  return signedUrl;
};

// ==========================================
// DELETE DOCUMENT
// ==========================================

export const deleteAgreementPdf = async (
  fileId?: string | null,
): Promise<void> => {
  if (!fileId) {
    return;
  }

  try {
    await imagekit.deleteFile(fileId);
  } catch (error) {
    console.error(
      "Agreement PDF cleanup failed:",
      error,
    );
  }
};