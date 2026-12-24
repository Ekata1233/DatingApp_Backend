import { randomUUID } from "node:crypto";
import type { UploadedFile } from "express-fileupload";
import imagekit from "../../../utils/imagekit";
import { AppError } from "../../rose/AppError";
import { UserReportRepository } from "./user-report.repository";
import type { ReportFilters, SendUserReportDTO } from "./user-report.validation";
import type { Reporter } from "./user-report.types";
import { evidenceExtension } from "./user-report.helper";

export const sendUserReportService = async (
  reporter: Reporter,
  payload: SendUserReportDTO,
  files: UploadedFile[] = [],
) => {
  if (files.length > 5) throw new AppError(400, "Attach at most 5 files");
  const extensions = files.map(evidenceExtension);
  const incident = await UserReportRepository.validateIncidentAccess(payload, reporter);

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
      incident, reporter, uploaded.map(file => file.url),
    );
  } catch (error) {
    await Promise.allSettled(uploaded.map(file => imagekit.deleteFile(file.fileId)));
    throw error;
  }
};

export async function listOrganizerReports(organizerId: string, businessId: string, filters: ReportFilters) {
  const [total, rows] = await UserReportRepository.findOrganizerReports(organizerId, businessId, filters);
  const data = rows.map(({ guestId, guest, event, details, mediaUrls, ...report }) => {
    const prefix = details.match(/^\[Ticket: ([^\]\r\n]+)\]\n/);
    return {
      ...report, eventTitle: event.title, userId: guestId, userName: guest?.full_name ?? null,
      ticketId: prefix?.[1] ?? null, details: details.slice(prefix?.[0].length ?? 0),
      mediaUrls: mediaUrls.map(src => imagekit.url({ src, signed: true, expireSeconds: 300 })),
    };
  });
  return { data, total, page: filters.page, limit: filters.limit };
}
