import {
  Prisma,
  EventStatus,
  EventDateStatus,
  EventReactiveStatus,
} from "@prisma/client";

// ======================================================
// TERMINAL DATE STATUS PRIORITY
// ======================================================

const getExcludedDateStatuses = (
  status: EventDateStatus,
): EventDateStatus[] => {
  switch (status) {
    case "COMPLETED":
      return ["SCHEDULED"];

    case "EXPIRED":
      return ["SCHEDULED", "COMPLETED"];

    case "CANCELLED":
      return [
        "SCHEDULED",
        "COMPLETED",
        "EXPIRED",
      ];

    default:
      return [];
  }
};

// ======================================================
// NORMAL EVENT STATUS FILTER
// ======================================================

export const buildEventStatusFilter = (
  status?: EventStatus,
  eventDateStatus?: EventDateStatus,
): Prisma.EventWhereInput => {
  const where: Prisma.EventWhereInput = {};

  if (status) {
    where.status = status;
  }

  // PUBLISHED + SCHEDULED

  if (
    status === "PUBLISHED" &&
    !eventDateStatus
  ) {
    where.dates = {
      some: {
        status: "SCHEDULED",
      },
    };

    return where;
  }

  // NO DATE STATUS FILTER

  if (!eventDateStatus) {
    return where;
  }

  // SCHEDULED DATE FILTER

  if (eventDateStatus === "SCHEDULED") {
    where.dates = {
      some: {
        status: "SCHEDULED",
      },
    };

    return where;
  }

  // TERMINAL DATE STATUS FILTER

  const excludedStatuses =
    getExcludedDateStatuses(eventDateStatus);

  where.status = status ?? {
    in: ["PUBLISHED", eventDateStatus],
  };

  where.dates = {
    some: {
      status: eventDateStatus,
    },

    none: {
      status: {
        in: excludedStatuses,
      },
    },
  };

  return where;
};

// ======================================================
// REACTIVATION STATUS FILTER
// ======================================================

export const buildReactivationStatusFilter = (
  status?: EventReactiveStatus,
  eventDateStatus?: EventDateStatus,
): Prisma.EventReactivationWhereInput => {
  const where: Prisma.EventReactivationWhereInput =
    {};

  if (status) {
    where.status = status;
  }

  // PUBLISHED + SCHEDULED PUBLISHED DATE

  if (
    status === "PUBLISHED" &&
    !eventDateStatus
  ) {
    where.publishedDates = {
      some: {
        status: "SCHEDULED",
      },
    };

    return where;
  }

  // NO DATE STATUS FILTER

  if (!eventDateStatus) {
    return where;
  }

  // SCHEDULED DATE FILTER

  if (eventDateStatus === "SCHEDULED") {
    where.publishedDates = {
      some: {
        status: "SCHEDULED",
      },
    };

    return where;
  }

  // TERMINAL DATE STATUS FILTER

  const excludedStatuses =
    getExcludedDateStatuses(eventDateStatus);

  where.status = status ?? {
    in: ["PUBLISHED", eventDateStatus],
  };

  where.publishedDates = {
    some: {
      status: eventDateStatus,
    },

    none: {
      status: {
        in: excludedStatuses,
      },
    },
  };

  return where;
};

// ======================================================
// RESOLVE EFFECTIVE DATE STATUS
// ======================================================

export const resolveEffectiveDateStatus = (
  dates: {
    status: EventDateStatus;
  }[],
): EventDateStatus | null => {
  const statuses = dates.map(
    (date) => date.status,
  );

  if (statuses.includes("SCHEDULED")) {
    return "SCHEDULED";
  }

  if (statuses.includes("COMPLETED")) {
    return "COMPLETED";
  }

  if (statuses.includes("EXPIRED")) {
    return "EXPIRED";
  }

  if (statuses.includes("CANCELLED")) {
    return "CANCELLED";
  }

  return null;
};

// ======================================================
// RESOLVE COMMON DISPLAY STATUS
// ======================================================

export const resolveEventDisplayStatus = (
  status: EventStatus | EventReactiveStatus,

  dates: {
    status: EventDateStatus;
  }[],
): string => {
  // Preserve request and review statuses

  if (
    status === "DRAFT" ||
    status === "SUBMITTED" ||
    status === "UNDER_REVIEW" ||
    status === "APPROVED" ||
    status === "REJECTED" ||
    status === "PAUSED"
  ) {
    return status;
  }

  const dateStatus =
    resolveEffectiveDateStatus(dates);

  // PUBLISHED + SCHEDULED

  if (dateStatus === "SCHEDULED") {
    return status === "PUBLISHED"
      ? "PUBLISHED"
      : "UNKNOWN";
  }

  // TERMINAL DATE STATUS

  if (
    dateStatus === "COMPLETED" ||
    dateStatus === "EXPIRED" ||
    dateStatus === "CANCELLED"
  ) {
    return dateStatus;
  }

  return status === "PUBLISHED"
    ? "UNKNOWN"
    : status;
};