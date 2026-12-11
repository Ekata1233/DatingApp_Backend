import {
  Prisma,
  HostStatus,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import imagekit from "../../../../utils/imagekit";

import {
  HostProfileAuthInput,
  type HostProfileImage,
  UpdateHostProfileServiceInput,
  HostProfileServiceError,
} from "./hostProfile.types";
import { prisma } from "../../../../prisma/prismaClient";

// ==========================================
// HOST PROFILE SELECT
// ==========================================

const hostProfileSelect = {
  id: true,
  partnerId: true,
  businessId: true,

  fullName: true,
  phoneNumber: true,
  email: true,
  gender: true,
  photoUrl: true,

  about: true,
  hostingExperience: true,
  eventsHostedCount: true,
  skills: true,
  languages: true,
  portfolioPhotos: true,
  portfolioLink: true,

  status: true,
  onboardingStep: true,
  onboardingCompleted: true,

  verifyId: {
    select: {
      aadhaarName: true,
      aadhaarStatus: true,
    },
  },

  createdAt: true,
  updatedAt: true,
} satisfies Prisma.HostSelect;

// ==========================================
// HOST PROFILE RESPONSE TYPE
// ==========================================

type HostProfile = Prisma.HostGetPayload<{
  select: typeof hostProfileSelect;
}>;

const hostProfileMembership = {
  acceptedAt: { not: null },
  declinedAt: null,
  removedAt: null,
} satisfies Prisma.HostWhereInput;

// ==========================================
// FORMAT HOST PROFILE RESPONSE
// ==========================================

const formatHostProfile = (host: HostProfile) => {
  const { verifyId, ...profile } = host;

  const verifiedName =
    verifyId?.aadhaarStatus === "VERIFIED"
      ? verifyId.aadhaarName
      : null;

  const displayName =
    verifiedName || host.fullName;

  const firstName =
    displayName.trim().split(/\s+/)[0] || "";

  const isProfileCompleted = Boolean(
    host.photoUrl &&
    host.about?.trim() &&
    host.hostingExperience &&
    host.skills.length > 0,
  );

  return {
    ...profile,

    firstName,

    nameOnEvents: firstName,

    verifiedFullName: verifiedName,

    isProfileCompleted,

    portfolioPhotosCount:
      host.portfolioPhotos.length,
  };
};

// ==========================================
// GET HOST PROFILE SERVICE
// ==========================================

export const getHostProfileService = async (
  input: HostProfileAuthInput,
) => {
  const { partnerId, businessId } = input;

  const host = await prisma.host.findUnique({
    where: {
      businessId_partnerId: {
        businessId,
        partnerId,
      },
      ...hostProfileMembership,
      status: {
        in: [HostStatus.ACTIVE, HostStatus.ONBOARDING, HostStatus.PAUSED],
      },
    },

    select: hostProfileSelect,
  });

  if (!host) {
    throw new HostProfileServiceError(
      "Host profile not found",
      404,
    );
  }

  return formatHostProfile(host);
};

// ==========================================
// UPDATE HOST PROFILE SERVICE
// ==========================================

export const updateHostProfileService = async (
  input: UpdateHostProfileServiceInput,
) => {
  const {
    partnerId,
    businessId,
    data,
    photo,
    portfolioImages,
  } = input;

  // ==========================================
  // STEP 1 - FIND HOST
  // ==========================================

  const host = await prisma.host.findUnique({
    where: {
      businessId_partnerId: {
        businessId,
        partnerId,
      },
      ...hostProfileMembership,
    },

    select: {
      id: true,
      status: true,
    },
  });

  if (!host) {
    throw new HostProfileServiceError(
      "Host profile not found",
      404,
    );
  }

  // ==========================================
  // STEP 2 - VALIDATE HOST STATUS
  // ==========================================

  const allowedStatuses: HostStatus[] = [
    HostStatus.ACTIVE,
    HostStatus.ONBOARDING,
  ];

  if (!allowedStatuses.includes(host.status)) {
    throw new HostProfileServiceError(
      "You are not allowed to update your profile",
      403,
    );
  }

  // ==========================================
  // STEP 3 - PREPARE UPDATE DATA
  // ==========================================

  const updateData: Prisma.HostUpdateInput = {};

  // About

  if (data.about !== undefined) {
    updateData.about = data.about;
  }

  // Hosting experience

  if (data.hostingExperience !== undefined) {
    updateData.hostingExperience =
      data.hostingExperience;
  }

  // Events hosted count

  if (data.eventsHostedCount !== undefined) {
    updateData.eventsHostedCount =
      data.eventsHostedCount;
  }

  // Skills

  if (data.skills !== undefined) {
    updateData.skills = {
      set: [...new Set(data.skills)],
    };
  }

  // Languages

  if (data.languages !== undefined) {
    updateData.languages = {
      set: [...new Set(data.languages)],
    };
  }

  // Portfolio photos

  if (data.portfolioPhotos !== undefined) {
    updateData.portfolioPhotos = {
      set: [...new Set(data.portfolioPhotos)],
    };
  }

  // Instagram or portfolio link

  if (data.portfolioLink !== undefined) {
    updateData.portfolioLink =
      data.portfolioLink;
  }

  // ==========================================
  // STEP 4 - UPDATE HOST PROFILE
  // ==========================================

  const uploadedIds: string[] = [];
  const upload = async (image: HostProfileImage, kind: "profile" | "portfolio") => {
    const result = await imagekit.upload({
      file: image.data,
      fileName: `${kind}-${randomUUID()}.${image.extension}`,
      folder: `/event-partner/host-profiles/${host.id}`,
    }).catch(() => {
      throw new HostProfileServiceError(`Unable to upload ${kind} photo`, 502);
    });
    uploadedIds.push(result.fileId);
    return result.url;
  };

  const saveProfile = async () => {
    if (photo) {
      updateData.photoUrl = await upload(photo, "profile");
    }

    if (portfolioImages.length) {
      const urls: string[] = [];
      for (const image of portfolioImages) {
        urls.push(await upload(image, "portfolio"));
      }
      updateData.portfolioPhotos = { set: urls };
    }

    return prisma.$transaction(async (tx) => {
      const result = await tx.host.updateMany({
        where: {
          id: host.id,
          partnerId,
          businessId,
          ...hostProfileMembership,

          status: {
            in: allowedStatuses,
          },
        },

        data: updateData,
      });

      if (result.count === 0) {
        throw new HostProfileServiceError(
          "Host profile cannot be updated",
          403,
        );
      }

      return tx.host.findUniqueOrThrow({
        where: {
          id: host.id,
        },

        select: hostProfileSelect,
      });
    });
  };

  const updatedHost = await saveProfile().catch(async (error: unknown) => {
    await Promise.all(uploadedIds.map((fileId) =>
      imagekit.deleteFile(fileId).catch((cleanupError: unknown) => {
        console.error("Unable to delete an unsaved host profile image", cleanupError);
      }),
    ));
    throw error;
  });

  // ==========================================
  // STEP 5 - RETURN RESPONSE
  // ==========================================

  return formatHostProfile(updatedHost);
};
