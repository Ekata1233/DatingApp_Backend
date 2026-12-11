/*
  Warnings:

  - The primary key for the `partner_agreements` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `agreementNumber` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `agreementVersion` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `businessId` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `businessLegalName` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `commissionGst` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `commissionPercentage` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `effectiveFrom` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `esignProvider` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `esignReferenceId` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `esignTransactionId` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `expiresAt` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `failureReason` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `payoutCycle` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `payoutDelayDays` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `signatureMethod` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `signedAt` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `signedDocumentHash` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `signedDocumentKey` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `signerDesignation` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `signerId` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `signerName` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `tdsPercentage` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `terminatedAt` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `terminationNoticeDays` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `unsignedDocumentHash` on the `partner_agreements` table. All the data in the column will be lost.
  - You are about to drop the column `unsignedDocumentKey` on the `partner_agreements` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[key]` on the table `partner_agreements` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `content` to the `partner_agreements` table without a default value. This is not possible if the table is not empty.
  - Added the required column `key` to the `partner_agreements` table without a default value. This is not possible if the table is not empty.
  - Added the required column `title` to the `partner_agreements` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "PartnerSupportContactType" AS ENUM ('PARTNER_MANAGER', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "OrganizerAgreementStatus" AS ENUM ('PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AgreementSigningMethod" AS ENUM ('AADHAAR_ESIGN', 'MANUAL_SIGNATURE', 'DSC');

-- DropForeignKey
ALTER TABLE "partner_agreements" DROP CONSTRAINT "partner_agreements_businessId_fkey";

-- DropForeignKey
ALTER TABLE "partner_agreements" DROP CONSTRAINT "partner_agreements_signerId_fkey";

-- DropIndex
DROP INDEX "partner_agreements_agreementNumber_key";

-- DropIndex
DROP INDEX "partner_agreements_businessId_status_idx";

-- DropIndex
DROP INDEX "partner_agreements_esignProvider_esignTransactionId_key";

-- DropIndex
DROP INDEX "partner_agreements_signerId_idx";

-- AlterTable
ALTER TABLE "partner_agreements" DROP CONSTRAINT "partner_agreements_pkey",
DROP COLUMN "agreementNumber",
DROP COLUMN "agreementVersion",
DROP COLUMN "businessId",
DROP COLUMN "businessLegalName",
DROP COLUMN "commissionGst",
DROP COLUMN "commissionPercentage",
DROP COLUMN "effectiveFrom",
DROP COLUMN "esignProvider",
DROP COLUMN "esignReferenceId",
DROP COLUMN "esignTransactionId",
DROP COLUMN "expiresAt",
DROP COLUMN "failureReason",
DROP COLUMN "payoutCycle",
DROP COLUMN "payoutDelayDays",
DROP COLUMN "signatureMethod",
DROP COLUMN "signedAt",
DROP COLUMN "signedDocumentHash",
DROP COLUMN "signedDocumentKey",
DROP COLUMN "signerDesignation",
DROP COLUMN "signerId",
DROP COLUMN "signerName",
DROP COLUMN "status",
DROP COLUMN "tdsPercentage",
DROP COLUMN "terminatedAt",
DROP COLUMN "terminationNoticeDays",
DROP COLUMN "unsignedDocumentHash",
DROP COLUMN "unsignedDocumentKey",
ADD COLUMN     "businessDetailsId" UUID,
ADD COLUMN     "content" TEXT NOT NULL,
ADD COLUMN     "eventPartnerId" UUID,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "key" TEXT NOT NULL,
ADD COLUMN     "title" TEXT NOT NULL,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "partner_agreements_pkey" PRIMARY KEY ("id");

-- CreateTable
CREATE TABLE "partner_support_contacts" (
    "id" TEXT NOT NULL,
    "type" "PartnerSupportContactType" NOT NULL,
    "title" TEXT NOT NULL,
    "contactName" TEXT,
    "phoneNumber" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL DEFAULT '+91',
    "availableDays" TEXT,
    "availableTime" TEXT,
    "description" TEXT,
    "is24x7" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partner_support_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organizer_agreements" (
    "id" UUID NOT NULL,
    "partnerId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "agreementId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "businessLegalName" TEXT NOT NULL,
    "originalPdfUrl" TEXT NOT NULL,
    "originalPdfFileId" TEXT NOT NULL,
    "originalPdfHash" TEXT NOT NULL,
    "signedPdfUrl" TEXT,
    "signedPdfFileId" TEXT,
    "signedPdfHash" TEXT,
    "signingMethod" "AgreementSigningMethod",
    "signatoryName" TEXT,
    "designation" TEXT,
    "hasAcceptedAgreement" BOOLEAN NOT NULL DEFAULT false,
    "acceptedAt" TIMESTAMP(3),
    "status" "OrganizerAgreementStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "adminRemarks" TEXT,
    "submittedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "verifiedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizerNotificationId" UUID,

    CONSTRAINT "organizer_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partner_support_contacts_type_key" ON "partner_support_contacts"("type");

-- CreateIndex
CREATE UNIQUE INDEX "organizer_agreements_businessId_key" ON "organizer_agreements"("businessId");

-- CreateIndex
CREATE INDEX "organizer_agreements_partnerId_idx" ON "organizer_agreements"("partnerId");

-- CreateIndex
CREATE INDEX "organizer_agreements_status_submittedAt_idx" ON "organizer_agreements"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "organizer_agreements_agreementId_idx" ON "organizer_agreements"("agreementId");

-- CreateIndex
CREATE UNIQUE INDEX "partner_agreements_key_key" ON "partner_agreements"("key");

-- AddForeignKey
ALTER TABLE "organizer_agreements" ADD CONSTRAINT "organizer_agreements_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business_details"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizer_agreements" ADD CONSTRAINT "organizer_agreements_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "partner_agreements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizer_agreements" ADD CONSTRAINT "organizer_agreements_organizerNotificationId_fkey" FOREIGN KEY ("organizerNotificationId") REFERENCES "organizer_notifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_agreements" ADD CONSTRAINT "partner_agreements_eventPartnerId_fkey" FOREIGN KEY ("eventPartnerId") REFERENCES "event_partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_agreements" ADD CONSTRAINT "partner_agreements_businessDetailsId_fkey" FOREIGN KEY ("businessDetailsId") REFERENCES "business_details"("id") ON DELETE SET NULL ON UPDATE CASCADE;
