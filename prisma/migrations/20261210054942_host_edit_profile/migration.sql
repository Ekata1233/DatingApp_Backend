-- CreateEnum
CREATE TYPE "HostingExperience" AS ENUM ('NEW_TO_HOSTING', 'UNDER_ONE_YEAR', 'ONE_TO_THREE_YEARS', 'THREE_PLUS_YEARS');

-- CreateEnum
CREATE TYPE "HostSkill" AS ENUM ('ICEBREAKERS_AND_GAMES', 'ANCHORING_MC', 'TREK_LEAD', 'FIRST_AID_CERTIFIED', 'PHOTOGRAPHY', 'MUSIC_DJ', 'TRAVEL_PLANNING', 'LANGUAGES_AND_CULTURE');

-- CreateEnum
CREATE TYPE "BusinessRegistrationDocumentType" AS ENUM ('CIN', 'LLPIN', 'UDYAM');

-- CreateEnum
CREATE TYPE "BusinessDocumentVerificationStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "hosts" ADD COLUMN     "about" VARCHAR(200),
ADD COLUMN     "eventsHostedCount" INTEGER,
ADD COLUMN     "hostingExperience" "HostingExperience",
ADD COLUMN     "portfolioLink" TEXT,
ADD COLUMN     "portfolioPhotos" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "skills" "HostSkill"[] DEFAULT ARRAY[]::"HostSkill"[];

-- CreateTable
CREATE TABLE "business_registration_documents" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "documentType" "BusinessRegistrationDocumentType" NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "documentKey" TEXT NOT NULL,
    "documentName" TEXT,
    "documentSize" INTEGER,
    "registeredName" TEXT,
    "registeredAt" TIMESTAMP(3),
    "status" "BusinessDocumentVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verificationDetails" JSONB,
    "verifiedById" UUID,
    "verifiedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "adminNote" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_registration_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_registration_documents_status_submittedAt_idx" ON "business_registration_documents"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "business_registration_documents_documentType_registrationNu_idx" ON "business_registration_documents"("documentType", "registrationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "business_registration_documents_businessId_documentType_key" ON "business_registration_documents"("businessId", "documentType");

-- AddForeignKey
ALTER TABLE "business_registration_documents" ADD CONSTRAINT "business_registration_documents_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business_details"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
