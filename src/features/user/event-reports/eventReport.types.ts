import { z } from "zod";
import { createEventReportSchema, getMyEventReportsSchema } from "./eventReport.validation";



export type CreateEventReportInput = z.infer<
  typeof createEventReportSchema
>;

export type GetMyEventReportsQuery = z.infer<
  typeof getMyEventReportsSchema
>;

export class EventReportError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);

    this.name = "EventReportError";
  }
}