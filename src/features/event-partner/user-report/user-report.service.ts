import { randomUUID } from "node:crypto";
import type { UploadedFile } from "express-fileupload";
import imagekit from "../../../utils/imagekit";
import { AppError } from "../../rose/AppError";
import { UserReportRepository } from "./user-report.repository";
import type { SendUserReportDTO } from "./user-report.validation";
import type { Reporter } from "./user-report.types";
import { evidenceExtension } from "./user-report.helper";

export const sendUserReportService = async (
  reporter: Reporter,
  payload: SendUserReportDTO,
  files: UploadedFile[] = [],
) => {
  if (files.length > 5) throw new AppError(400, "Attach at most 5 files");
  const extensions = files.map(evidenceExtension);
  await UserReportRepository.validateIncidentAccess(payload, reporter);

  const uploaded: { fileId: string; url: string }[] = [];
  try {
    for (const [index, file] of files.entries()) {
      const result = await imagekit.upload({
        file: file.data,
        fileName: `${randomUUID()}.${extensions[index]}`,
        folder: "/event-incidents",
        isPrivateFile: true,
      });
      uploaded.push(result);
    }
    return await UserReportRepository.insertIncident(
      payload, reporter, uploaded.map(file => file.url),
    );
  } catch (error) {
    await Promise.allSettled(uploaded.map(file => imagekit.deleteFile(file.fileId)));
    throw error;
  }
};
