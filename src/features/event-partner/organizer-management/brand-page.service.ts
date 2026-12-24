import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../prisma/prismaClient";
import imagekit from "../../../utils/imagekit";
import type { BrandPageInput } from "./brand-page.validation";
import { getEventStartingPrice } from "../../user/events/userEvent.utils";
import {
  bookedTicketWhere, getBookedSeatsByDate, getSeatCapacity, paidBookingWhere,
} from "../events/event.details.helper";

export class BrandPageError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
  }
}

type BrandImage = { data: Buffer; extension: "jpg" | "png" };
type BrandImages = { logo?: BrandImage; coverPhoto?: BrandImage };

const brandPageSelect = {
  id: true,
  brandName: true,
  tradeName: true,
  logoUrl: true,
  coverPhotoUrl: true,
  tagline: true,
  description: true,
  instagramUrl: true,
  website: true,
  hostingSince: true,
} as const satisfies Prisma.BusinessDetailsSelect;

const formatBrandPage = ({
  id,
  brandName,
  tradeName,
  ...profile
}: Prisma.BusinessDetailsGetPayload<{ select: typeof brandPageSelect }>) => ({
  businessId: id,
  brandName: brandName || tradeName,
  ...profile,
});

export const getBrandPage = async (businessId: string, guestView = false) => {
  const business = await prisma.businessDetails.findUnique({
    where: {
      id: businessId,
      ...(guestView ? {
        status: "ACTIVE",
        onboardingCompleted: true,
        partner: { accountStatus: "ACTIVE", deletedAt: null },
      } : {}),
    },
    select: {
      ...brandPageSelect,
      yourEvents: { select: { baseCity: true, hostingCities: true } },
    },
  });
  if (!business || (guestView && (!business.logoUrl || !business.tagline))) {
    throw new BrandPageError(404, "Brand page not found");
  }
  const { yourEvents, ...profile } = business;
  const eventWhere = { businessDetailsId: businessId, isDeleted: false };
  const reviewWhere = {
    businessId, isDeleted: false, status: "PUBLISHED",
  } satisfies Prisma.BusinessReviewWhereInput;
  const [totalEventsHosted, guests, ratings, reviews, dates] = await Promise.all([
    prisma.event.count({
      where: {
        ...eventWhere,
        OR: [{ status: "COMPLETED" }, { dates: { some: { status: "COMPLETED" } } }],
      },
    }),
    prisma.eventBookingTicket.aggregate({
      where: { ...bookedTicketWhere, booking: { ...paidBookingWhere, event: eventWhere } },
      _sum: { guestCount: true },
    }),
    prisma.businessReview.aggregate({ where: reviewWhere, _avg: { rating: true } }),
    prisma.businessReview.findMany({
      where: reviewWhere,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 3,
      select: {
        rating: true, comment: true, createdAt: true, isAnonymous: true,
        user: { select: { full_name: true } },
      },
    }),
    prisma.eventDate.findMany({
      where: {
        event: { ...eventWhere, status: "PUBLISHED" },
        status: "SCHEDULED", startDateTime: { gt: new Date() },
      },
      orderBy: [{ startDateTime: "asc" }, { id: "asc" }],
      select: {
        id: true, startDateTime: true, endDateTime: true, timezone: true,
        totalGuestCapacity: true,
        ticketInventories: { select: {
          ticketType: true, totalCapacity: true, bookedQuantity: true,
          reservedQuantity: true, guestsPerTicket: true, isActive: true, sellingPrice: true,
        } },
        event: { select: {
          id: true, title: true, priceType: true, totalCapacity: true,
          menCapacity: true, womenCapacity: true, otherCapacity: true, coupleCapacity: true,
          menEntryPrice: true, womenEntryPrice: true, otherEntryPrice: true, coupleEntryPrice: true,
          menDiscountedPrice: true, womenDiscountedPrice: true,
          otherDiscountedPrice: true, coupleDiscountedPrice: true,
          menDiscountPercentage: true, womenDiscountPercentage: true,
          otherDiscountPercentage: true, coupleDiscountPercentage: true,
          photos: {
            where: { photoType: "EVENT" }, orderBy: { sortOrder: "asc" },
            take: 1, select: { photoUrl: true },
          },
        } },
      },
    }),
  ]);
  const booked = await getBookedSeatsByDate(dates.map(date => date.id));
  return {
    ...formatBrandPage(profile),
    totalEventsHosted,
    totalConfirmedGuests: guests._sum.guestCount ?? 0,
    averageRating: Number((ratings._avg.rating ?? 0).toFixed(1)),
    latestReviews: reviews.map(({ user, isAnonymous, ...review }) => ({
      ...review,
      reviewerName: isAnonymous ? "Anonymous guest" : user.full_name?.trim() || "Guest",
    })),
    hostedCities: yourEvents
      ? [...new Set([yourEvents.baseCity, ...yourEvents.hostingCities])]
      : [],
    upcomingEvents: dates.map(date => {
      const { event, ticketInventories, startDateTime, endDateTime, timezone } = date;
      const { totalCapacity } = getSeatCapacity(event, date, ticketInventories);
      const active = ticketInventories.filter(item => item.isActive);
      let seatsLeft = totalCapacity - (booked.get(date.id) ?? 0);
      let available = 0;
      for (const item of active) {
        seatsLeft -= item.reservedQuantity * item.guestsPerTicket;
        available += Math.max(0, item.totalCapacity - item.bookedQuantity - item.reservedQuantity)
          * item.guestsPerTicket;
      }
      if (ticketInventories.length) seatsLeft = Math.min(seatsLeft, available);
      return {
        title: event.title, startDateTime, endDateTime, timezone,
        seatsLeft: Math.max(0, seatsLeft),
        price: active.length
          ? Math.min(...active.map(item => Number(item.sellingPrice)))
          : getEventStartingPrice(event),
        image: event.photos[0]?.photoUrl ?? null,
      };
    }),
  };
};

export const saveBrandPage = async (
  businessId: string,
  input: BrandPageInput,
  images: BrandImages,
) => {
  const current = await prisma.businessDetails.findUniqueOrThrow({
    where: { id: businessId },
    select: { logoUrl: true },
  });
  if (!current.logoUrl && !images.logo) {
    throw new BrandPageError(400, "Upload a logo for your brand page");
  }

  const uploadedIds: string[] = [];
  const upload = async (image: BrandImage, kind: keyof BrandImages) => {
    const uploaded = await imagekit.upload({
      file: image.data,
      fileName: `${kind}-${randomUUID()}.${image.extension}`,
      folder: `/event-partner/brand-pages/${businessId}`,
    }).catch(() => {
      throw new BrandPageError(502, "Unable to upload the brand image");
    });
    if (uploaded.fileId) uploadedIds.push(uploaded.fileId);
    if (uploaded.fileType !== "image" || !uploaded.url ||
        !Number.isInteger(uploaded.width) || !Number.isInteger(uploaded.height) ||
        uploaded.width < 1 || uploaded.height < 1) {
      throw new BrandPageError(400, "Upload a valid JPEG or PNG image");
    }
    // if (kind === "logo" && (uploaded.width !== uploaded.height || uploaded.width < 400)) {
    //   throw new BrandPageError(400, "Logo must be square and at least 400 × 400 px");
    // }
    return uploaded.url;
  };

  try {
    const logoUrl = images.logo ? await upload(images.logo, "logo") : undefined;
    const coverPhotoUrl = images.coverPhoto
      ? await upload(images.coverPhoto, "coverPhoto")
      : input.removeCoverPhoto ? null : undefined;

    const business = await prisma.businessDetails.update({
      where: { id: businessId },
      data: {
        tagline: input.tagline,
        description: input.description === undefined ? undefined : input.description || null,
        instagramUrl: input.instagramUrl === undefined ? undefined : input.instagramUrl || null,
        website: input.website === undefined ? undefined : input.website || null,
        hostingSince: input.hostingSince === undefined ? undefined : input.hostingSince || null,
        logoUrl,
        coverPhotoUrl,
      },
      select: brandPageSelect,
    });
    return formatBrandPage(business);
  } catch (error) {
    await Promise.all(uploadedIds.map((id) => imagekit.deleteFile(id).catch(() => {
      console.error("Unable to delete an unsaved brand image");
    })));
    throw error;
  }
};
