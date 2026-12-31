import { prisma } from "../../../prisma/prismaClient";
import type { AddEventCancellationPolicyDTO } from "./eventCancellationPolicy.validation";

export const addEventCancellationPolicyService = async (data: AddEventCancellationPolicyDTO) => {
  if (Array.isArray(data)) {
    return prisma.eventCancellationPolicyConfig.createManyAndReturn({ data });
  }
  return prisma.eventCancellationPolicyConfig.create({ data });
};

export const getEventCancellationPoliciesService = async (title?: string) => {
  return prisma.eventCancellationPolicyConfig.findMany({
    where: { title },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
};
