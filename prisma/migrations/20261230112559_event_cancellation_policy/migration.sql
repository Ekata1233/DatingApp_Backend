-- AlterTable
ALTER TABLE "events" ADD COLUMN     "cancellationPolicyId" INTEGER;

-- CreateTable
CREATE TABLE "event_cancellation_policies" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_cancellation_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_cancellation_policies_title_key" ON "event_cancellation_policies"("title");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_cancellationPolicyId_fkey" FOREIGN KEY ("cancellationPolicyId") REFERENCES "event_cancellation_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
