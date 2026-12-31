-- CreateTable
CREATE TABLE "organizer_reports" (
    "id" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "reason" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "isOpen" BOOLEAN DEFAULT true,
    "adminNote" TEXT,
    "reviewedById" UUID,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizer_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "organizer_reports_businessId_createdAt_idx" ON "organizer_reports"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "organizer_reports_status_createdAt_idx" ON "organizer_reports"("status", "createdAt");

-- CreateIndex
CREATE INDEX "organizer_reports_createdAt_idx" ON "organizer_reports"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "organizer_reports_reporterId_businessId_isOpen_key" ON "organizer_reports"("reporterId", "businessId", "isOpen");

-- AddForeignKey
ALTER TABLE "organizer_reports" ADD CONSTRAINT "organizer_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizer_reports" ADD CONSTRAINT "organizer_reports_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business_details"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
