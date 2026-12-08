import {
  Prisma,
  OrganizerAttentionType,
  OrganizerAttentionStatus,
  OrganizerAttentionPriority,
  OrganizerAttentionActionType,
} from "@prisma/client";

import {
  OrganizerAttentionServiceError,
  CreateOrganizerAttentionInput,
  GetOrganizerAttentionsInput,
  GetOrganizerAttentionInput,
  GetOrganizerAttentionSummaryInput,
  CreateEventRejectionAttentionInput,
  ResolveEventAttentionInput,
} from "./organizerAttention.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// COMMON ATTENTION SELECT
// ==========================================

const organizerAttentionSelect = {
  id: true,

  eventId: true,
  eventDateId: true,

  type: true,
  priority: true,
  status: true,

  title: true,
  description: true,
  icon: true,

  actionType: true,
  actionLabel: true,

  metadata: true,

  isDismissible: true,

  dueAt: true,
  resolvedAt: true,
  dismissedAt: true,

  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OrganizerAttentionSelect;

// ==========================================
// COMMON ATTENTION ORDER
// ==========================================

const attentionOrderBy:
  Prisma.OrganizerAttentionOrderByWithRelationInput[] = [
    {
      priority: "asc",
    },
    {
      createdAt: "desc",
    },
    {
      id: "desc",
    },
  ];

// ==========================================
// CREATE ORGANIZER ATTENTION
// INTERNAL SERVICE
// ==========================================

export const createOrganizerAttentionService = async (
  input: CreateOrganizerAttentionInput,
  db: Prisma.TransactionClient = prisma,
) => {
  // Validate business ownership

  const business = await db.businessDetails.findFirst({
    where: {
      id: input.businessId,
      partnerId: input.partnerId,
    },
    select: {
      id: true,
    },
  });

  if (!business) {
    throw new OrganizerAttentionServiceError(
      "Business not found",
      404,
    );
  }

  // Validate event ownership

  if (input.eventId) {
    const event = await db.event.findFirst({
      where: {
        id: input.eventId,
        businessDetailsId: input.businessId,
        isDeleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!event) {
      throw new OrganizerAttentionServiceError(
        "Event not found",
        404,
      );
    }
  }

  // Validate event date

  if (input.eventDateId) {
    if (!input.eventId) {
      throw new OrganizerAttentionServiceError(
        "Event ID is required when event date ID is provided",
        400,
      );
    }

    const eventDate = await db.eventDate.findFirst({
      where: {
        id: input.eventDateId,
        eventId: input.eventId,
      },
      select: {
        id: true,
      },
    });

    if (!eventDate) {
      throw new OrganizerAttentionServiceError(
        "Event date not found",
        404,
      );
    }
  }

  // Scope the source key to the business

  const sourceKey =
    `${input.businessId}:${input.sourceKey}`;

  // Prevent duplicate attention records

  return db.organizerAttention.upsert({
    where: {
      sourceKey,
    },

    update: {},

    create: {
      partnerId: input.partnerId,
      businessId: input.businessId,

      eventId: input.eventId,
      eventDateId: input.eventDateId,

      type: input.type,

      priority:
        input.priority ??
        OrganizerAttentionPriority.NORMAL,

      status: OrganizerAttentionStatus.PENDING,

      title: input.title,
      description: input.description,
      icon: input.icon,

      actionType: input.actionType,
      actionLabel: input.actionLabel,

      metadata: input.metadata,

      sourceKey,

      isDismissible: input.isDismissible ?? false,

      dueAt: input.dueAt,
    },

    select: organizerAttentionSelect,
  });
};

// ==========================================
// GET ALL ORGANIZER ATTENTIONS
// ==========================================

export const getAllOrganizerAttentionsService = async (
  input: GetOrganizerAttentionsInput,
) => {
  const {
    partnerId,
    businessId,
    page,
    limit,
    type,
    priority,
    status,
    search,
  } = input;

  const skip = (page - 1) * limit;

  const baseWhere: Prisma.OrganizerAttentionWhereInput = {
    partnerId,
    businessId,
  };

  const where: Prisma.OrganizerAttentionWhereInput = {
    ...baseWhere,
    status: {
      equals: status,
      not: OrganizerAttentionStatus.DISMISSED,
    },
  };

  // Filter by type

  if (type) {
    where.type = type;
  }

  // Filter by priority

  if (priority) {
    where.priority = priority;
  }

  // Search

  if (search?.trim()) {
    where.OR = [
      {
        title: {
          contains: search.trim(),
          mode: "insensitive",
        },
      },
      {
        description: {
          contains: search.trim(),
          mode: "insensitive",
        },
      },
    ];
  }

  const [
    items,
    totalItems,
    pendingCount,
    urgentCount,
    resolvedCount,
    dismissedCount,
  ] = await prisma.$transaction(
    [
      prisma.organizerAttention.findMany({
        where,

        skip,
        take: limit,

        orderBy: attentionOrderBy,

        select: organizerAttentionSelect,
      }),

      prisma.organizerAttention.count({
        where,
      }),

      prisma.organizerAttention.count({
        where: {
          ...baseWhere,
          status: OrganizerAttentionStatus.PENDING,
        },
      }),

      prisma.organizerAttention.count({
        where: {
          ...baseWhere,
          status: OrganizerAttentionStatus.PENDING,
          priority: OrganizerAttentionPriority.URGENT,
        },
      }),

      prisma.organizerAttention.count({
        where: {
          ...baseWhere,
          status: OrganizerAttentionStatus.RESOLVED,
        },
      }),

      prisma.organizerAttention.count({
        where: {
          ...baseWhere,
          status: OrganizerAttentionStatus.DISMISSED,
        },
      }),
    ],
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );

  const totalPages = Math.ceil(totalItems / limit);

  return {
    title: "Needs your attention",

    summary: {
      pendingCount,
      urgentCount,
      resolvedCount,
      dismissedCount,
    },

    filters: {
      type: type ?? null,
      priority: priority ?? null,
      status,
      search: search ?? null,
    },

    items,

    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
};

// ==========================================
// GET ORGANIZER ATTENTION SUMMARY
// USED IN ORGANIZER DASHBOARD
// ==========================================

export const getOrganizerAttentionSummaryService = async (
  input: GetOrganizerAttentionSummaryInput,
) => {
  const {
    partnerId,
    businessId,
    limit = 5,
  } = input;

  const where: Prisma.OrganizerAttentionWhereInput = {
    partnerId,
    businessId,
    status: OrganizerAttentionStatus.PENDING,
  };

  const [
    totalCount,
    urgentCount,
    highCount,
    normalCount,
    lowCount,
    items,
  ] = await prisma.$transaction(
    [
      prisma.organizerAttention.count({
        where,
      }),

      prisma.organizerAttention.count({
        where: {
          ...where,
          priority: OrganizerAttentionPriority.URGENT,
        },
      }),

      prisma.organizerAttention.count({
        where: {
          ...where,
          priority: OrganizerAttentionPriority.HIGH,
        },
      }),

      prisma.organizerAttention.count({
        where: {
          ...where,
          priority: OrganizerAttentionPriority.NORMAL,
        },
      }),

      prisma.organizerAttention.count({
        where: {
          ...where,
          priority: OrganizerAttentionPriority.LOW,
        },
      }),

      prisma.organizerAttention.findMany({
        where,

        take: limit,

        orderBy: attentionOrderBy,

        select: organizerAttentionSelect,
      }),
    ],
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );

  return {
    title: "Needs your attention",

    totalCount,
    urgentCount,
    highCount,
    normalCount,
    lowCount,

    hasMore: totalCount > items.length,

    items,
  };
};



// ==========================================
// DISMISS ORGANIZER ATTENTION
// ==========================================

export const dismissOrganizerAttentionService = async (
  input: GetOrganizerAttentionInput,
) => {
  const {
    attentionId,
    partnerId,
    businessId,
  } = input;

  return prisma.$transaction(async (tx) => {
    const attention = await tx.organizerAttention.findFirst({
      where: {
        id: attentionId,
        partnerId,
        businessId,
      },
      select: {
        ...organizerAttentionSelect,
      },
    });

    if (!attention) {
      throw new OrganizerAttentionServiceError(
        "Attention item not found",
        404,
      );
    }

    // Idempotent dismissal

    if (
      attention.status ===
      OrganizerAttentionStatus.DISMISSED
    ) {
      return attention;
    }

    // Only pending items can be dismissed

    if (
      attention.status !==
      OrganizerAttentionStatus.PENDING
    ) {
      throw new OrganizerAttentionServiceError(
        "Only pending attention items can be dismissed",
        409,
      );
    }

    const isEventChangesRequested =
      attention.type === OrganizerAttentionType.EVENT_CHANGES_REQUESTED;

    if (!attention.isDismissible && !isEventChangesRequested) {
      throw new OrganizerAttentionServiceError(
        "This attention item requires action and cannot be dismissed",
        409,
      );
    }

    // Atomic conditional update

    const updated = await tx.organizerAttention.updateMany({
      where: {
        id: attentionId,
        partnerId,
        businessId,

        status: OrganizerAttentionStatus.PENDING,

        OR: [
          { isDismissible: true },
          { type: OrganizerAttentionType.EVENT_CHANGES_REQUESTED },
        ],
      },

      data: {
        status: OrganizerAttentionStatus.DISMISSED,
        dismissedAt: new Date(),
      },
    });

    if (updated.count !== 1) {
      throw new OrganizerAttentionServiceError(
        "Attention status has changed. Please refresh and try again",
        409,
      );
    }

    return tx.organizerAttention.findUniqueOrThrow({
      where: {
        id: attentionId,
      },

      select: organizerAttentionSelect,
    });
  });
};

// ==========================================
// CREATE EVENT REJECTION ATTENTION
// CALLED FROM ADMIN EVENT REJECTION SERVICE
// ==========================================

export const createEventRejectionAttentionService = async (
  input: CreateEventRejectionAttentionInput,
  db: Prisma.TransactionClient = prisma,
) => {
  const {
    partnerId,
    businessId,
    eventId,
    eventTitle,
    rejectionReason,
    submittedAt,
    changesCount,
  } = input;

  const hasChangesCount =
    Number.isInteger(changesCount) &&
    Number(changesCount) > 0;

  const title = hasChangesCount
    ? `${eventTitle} needs ${changesCount} ${
        changesCount === 1 ? "change" : "changes"
      }`
    : `${eventTitle} needs changes`;

  return createOrganizerAttentionService(
    {
      partnerId,
      businessId,

      eventId,

      type:
        OrganizerAttentionType.EVENT_CHANGES_REQUESTED,

      priority: OrganizerAttentionPriority.URGENT,

      title,

      description:
        "Welvors review · not on sale until you resubmit",

      icon: "PENCIL",

      actionType: OrganizerAttentionActionType.FIX_EVENT,

      actionLabel: "Fix",

      isDismissible: true,

      sourceKey:
        `EVENT_CHANGES_REQUESTED:${eventId}:${submittedAt.toISOString()}`,

      metadata: {
        rejectionReason,
        changesCount: hasChangesCount
          ? Number(changesCount)
          : null,
        submittedAt: submittedAt.toISOString(),
      },
    },
    db,
  );
};

// ==========================================
// RESOLVE EVENT ATTENTION
// INTERNAL SERVICE
// ==========================================

export const resolveEventAttentionService = async (
  input: ResolveEventAttentionInput,
  db: Prisma.TransactionClient = prisma,
) => {
  const {
    partnerId,
    businessId,
    eventId,
    type,
  } = input;

  const where: Prisma.OrganizerAttentionWhereInput = {
    partnerId,
    businessId,
    eventId,

    status: OrganizerAttentionStatus.PENDING,
  };

  if (type) {
    where.type = type;
  }

  const result = await db.organizerAttention.updateMany({
    where,

    data: {
      status: OrganizerAttentionStatus.RESOLVED,
      resolvedAt: new Date(),
    },
  });

  return {
    resolvedCount: result.count,
  };
};
