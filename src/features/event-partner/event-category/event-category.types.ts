import { EventDurationType } from "@prisma/client";

/* ==========================================================
   CREATE CATEGORY INPUT
========================================================== */

export interface CreateEventCategoryInput {
  label: string;
  value: string;
  eventDurationType: EventDurationType;
  icon?: string | null;
  imageUrl?: string | null;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

/* ==========================================================
   UPDATE CATEGORY INPUT
========================================================== */

export interface UpdateEventCategoryInput {
  label?: string;
  value?: string;
  eventDurationType?: EventDurationType;
  icon?: string | null;
  imageUrl?: string | null;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}