import type { UploadedFile } from "express-fileupload";
import { AppError } from "../../rose/AppError";

export function evidenceExtension(file: UploadedFile) {
  if (file.truncated || file.size > 30 * 1024 * 1024) {
    throw new AppError(413, "Each file must be at most 30 MB");
  }
  const data = file.data;
  const header = data.subarray(0, 8).toString("hex");
  if (file.mimetype === "image/jpeg" && header.startsWith("ffd8ff")) return "jpg";
  if (file.mimetype === "image/png" && header === "89504e470d0a1a0a") return "png";
  if (file.mimetype === "image/webp" && data.toString("ascii", 0, 4) === "RIFF" &&
      data.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (data.toString("ascii", 4, 8) === "ftyp") {
    if (file.mimetype === "video/mp4") return "mp4";
    if (file.mimetype === "video/quicktime") return "mov";
  }
  throw new AppError(400, "Evidence must be JPEG, PNG, WebP, MP4 or MOV");
}
