import {
  Prisma,
  type EventAfter,
} from "@prisma/client";


import {
  adminEventAfterStepSchema,
} from "./adminEventAfter.validation";

import type {
  AdminEventAfterStepInput,
  CreateAdminEventAfterInput,
  UpdateAdminEventAfterInput,
  ToggleAdminEventAfterInput,
} from "./adminEventAfter.validation";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// GLOBAL CONFIGURATION ID
// ==========================================

const GLOBAL_EVENT_AFTER_ID = "GLOBAL";

// ==========================================
// CUSTOM SERVICE ERROR
// ==========================================

export class AdminEventAfterError extends Error {
  public readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number = 400,
  ) {
    super(message);

    this.name = "AdminEventAfterError";

    this.statusCode = statusCode;
  }
}

// ==========================================
// SORT AFTER EVENT STEPS
// ==========================================

const sortAfterEventSteps = (
  steps: AdminEventAfterStepInput[],
): AdminEventAfterStepInput[] => {
  return [...steps].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
};

// ==========================================
// PARSE DATABASE JSON STEPS
// ==========================================

const parseAfterEventSteps = (
  value: Prisma.JsonValue,
): AdminEventAfterStepInput[] => {
  const result = adminEventAfterStepSchema
    .array()
    .safeParse(value);

  if (!result.success) {
    throw new AdminEventAfterError(
      "Invalid after event configuration stored in database",
      500,
    );
  }

  return sortAfterEventSteps(result.data);
};

// ==========================================
// FORMAT RESPONSE
// ==========================================

const formatAdminEventAfter = (
  config: EventAfter,
) => {
  const steps = parseAfterEventSteps(
    config.afterEventSteps,
  );

  return {
    id: config.id,

    isConfigured: true,

    afterEventPrivacyMessage:
      config.afterEventPrivacyMessage,

    totalSteps: steps.length,

    afterEventSteps: steps,

    isActive: config.isActive,

    createdAt: config.createdAt,

    updatedAt: config.updatedAt,
  };
};

// ==========================================
// CREATE AFTER EVENT CONFIGURATION
// ==========================================

export const createAdminEventAfterService =
  async (
    input: CreateAdminEventAfterInput,
  ) => {
    const existingConfig =
      await prisma.eventAfter.findUnique({
        where: {
          id: GLOBAL_EVENT_AFTER_ID,
        },

        select: {
          id: true,
        },
      });

    if (existingConfig) {
      throw new AdminEventAfterError(
        "After event configuration already exists. Please use update API.",
        409,
      );
    }

    const steps = sortAfterEventSteps(
      input.afterEventSteps,
    );

    const config = await prisma.eventAfter.create({
      data: {
        id: GLOBAL_EVENT_AFTER_ID,

        afterEventPrivacyMessage:
          input.afterEventPrivacyMessage ?? null,

        afterEventSteps:
          steps as Prisma.InputJsonValue,

        isActive: input.isActive,
      },
    });

    return formatAdminEventAfter(config);
  };

// ==========================================
// GET AFTER EVENT CONFIGURATION
// ==========================================

export const getAdminEventAfterService =
  async () => {
    const config =
      await prisma.eventAfter.findUnique({
        where: {
          id: GLOBAL_EVENT_AFTER_ID,
        },
      });

    // Return empty configuration if not created

    if (!config) {
      return {
        id: null,

        isConfigured: false,

        afterEventPrivacyMessage: null,

        totalSteps: 0,

        afterEventSteps: [],

        isActive: false,

        createdAt: null,

        updatedAt: null,
      };
    }

    return formatAdminEventAfter(config);
  };

// ==========================================
// UPDATE AFTER EVENT CONFIGURATION
// ==========================================

export const updateAdminEventAfterService =
  async (
    input: UpdateAdminEventAfterInput,
  ) => {
    const data: Prisma.EventAfterUpdateInput = {};

    // Update privacy message only if provided

    if (
      input.afterEventPrivacyMessage !== undefined
    ) {
      data.afterEventPrivacyMessage =
        input.afterEventPrivacyMessage;
    }

    // Replace steps only if provided

    if (input.afterEventSteps !== undefined) {
      data.afterEventSteps =
        sortAfterEventSteps(
          input.afterEventSteps,
        ) as Prisma.InputJsonValue;
    }

    // Update active status only if provided

    if (input.isActive !== undefined) {
      data.isActive = input.isActive;
    }

    const config = await prisma.eventAfter.update({
      where: {
        id: GLOBAL_EVENT_AFTER_ID,
      },

      data,
    });

    return formatAdminEventAfter(config);
  };

// ==========================================
// TOGGLE AFTER EVENT STATUS
// ==========================================

export const toggleAdminEventAfterService =
  async (
    input: ToggleAdminEventAfterInput,
  ) => {
    const config = await prisma.eventAfter.update({
      where: {
        id: GLOBAL_EVENT_AFTER_ID,
      },

      data: {
        isActive: input.isActive,
      },
    });

    return formatAdminEventAfter(config);
  };

// ==========================================
// DELETE AFTER EVENT CONFIGURATION
// ==========================================

export const deleteAdminEventAfterService =
  async () => {
    await prisma.eventAfter.delete({
      where: {
        id: GLOBAL_EVENT_AFTER_ID,
      },
    });

    return {
      id: GLOBAL_EVENT_AFTER_ID,

      isConfigured: false,

      afterEventPrivacyMessage: null,

      totalSteps: 0,

      afterEventSteps: [],

      isActive: false,
    };
  };

// ==========================================
// GET PUBLIC AFTER EVENT CONFIGURATION
// ==========================================

export const getPublicEventAfterService =
  async () => {
    const config =
      await prisma.eventAfter.findUnique({
        where: {
          id: GLOBAL_EVENT_AFTER_ID,
        },

        select: {
          afterEventPrivacyMessage: true,

          afterEventSteps: true,

          isActive: true,
        },
      });

    // Hide section if not configured or inactive

    if (!config || !config.isActive) {
      return {
        isActive: false,

        afterEventPrivacyMessage: null,

        totalSteps: 0,

        afterEventSteps: [],
      };
    }

    const steps = parseAfterEventSteps(
      config.afterEventSteps,
    );

    return {
      isActive: true,

      afterEventPrivacyMessage:
        config.afterEventPrivacyMessage,

      totalSteps: steps.length,

      afterEventSteps: steps,
    };
  };