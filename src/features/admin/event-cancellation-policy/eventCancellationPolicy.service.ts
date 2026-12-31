import { prisma } from "../../../prisma/prismaClient";
import type { AddEventCancellationPolicyDTO } from "./eventCancellationPolicy.validation";

export const addEventCancellationPolicyService = async (data: AddEventCancellationPolicyDTO) => {
  const policies = Array.isArray(data) ? data : [data];
  const saved = await prisma.$transaction(
    policies.map(({ id, title, description }) =>
      id !== undefined
        ? prisma.eventCancellationPolicyConfig.update({
            where: { id },
            data: { title, description },
          })
        : prisma.eventCancellationPolicyConfig.upsert({
            where: { title },
            create: { title, description },
            update: { description },
          }),
    ),
  );
  return Array.isArray(data) ? saved : saved[0];
};

export const getEventCancellationPoliciesService = async (title?: string) => {
  return prisma.eventCancellationPolicyConfig.findMany({
    where: { title },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
};
