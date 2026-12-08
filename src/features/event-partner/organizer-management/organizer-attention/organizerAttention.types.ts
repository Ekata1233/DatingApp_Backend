import {
  OrganizerAttentionType,
  OrganizerAttentionPriority,
  OrganizerAttentionStatus,
  OrganizerAttentionActionType,
  Prisma,
} from "@prisma/client";

// ==========================================
// SERVICE ERROR
// ==========================================

export class OrganizerAttentionServiceError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number = 400) {
    super(message);

    this.name = "OrganizerAttentionServiceError";
    this.statusCode = statusCode;
  }
}

// ==========================================
// ORGANIZER CONTEXT
// ==========================================

export interface OrganizerAttentionContext {
  partnerId: string;
  businessId: string;
}

// ==========================================
// GET ALL ATTENTION INPUT
// ==========================================

export interface GetOrganizerAttentionsInput
  extends OrganizerAttentionContext {
  page: number;
  limit: number;

  type?: OrganizerAttentionType;
  priority?: OrganizerAttentionPriority;
  status: OrganizerAttentionStatus;

  search?: string;
}

// ==========================================
// GET SINGLE ATTENTION INPUT
// ==========================================

export interface GetOrganizerAttentionInput
  extends OrganizerAttentionContext {
  attentionId: string;
}

// ==========================================
// CREATE ATTENTION INPUT
// ==========================================

export interface CreateOrganizerAttentionInput
  extends OrganizerAttentionContext {
  eventId?: string;
  eventDateId?: string;

  type: OrganizerAttentionType;
  priority?: OrganizerAttentionPriority;

  title: string;
  description?: string;
  icon?: string;

  actionType?: OrganizerAttentionActionType;
  actionLabel?: string;

  metadata?: Prisma.InputJsonValue;

  sourceKey: string;

  isDismissible?: boolean;
  dueAt?: Date;
}

// ==========================================
// ATTENTION SUMMARY INPUT
// ==========================================

export interface GetOrganizerAttentionSummaryInput
  extends OrganizerAttentionContext {
  limit?: number;
}

// ==========================================
// EVENT REJECTION ATTENTION INPUT
// ==========================================

export interface CreateEventRejectionAttentionInput {
  partnerId: string;
  businessId: string;

  eventId: string;
  eventTitle: string;

  rejectionReason: string;
  submittedAt: Date;

  changesCount?: number;
}

// ==========================================
// RESOLVE EVENT ATTENTION INPUT
// ==========================================

export interface ResolveEventAttentionInput
  extends OrganizerAttentionContext {
  eventId: string;
  type?: OrganizerAttentionType;
}