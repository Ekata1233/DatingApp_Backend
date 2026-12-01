ALTER TABLE "events"
ADD COLUMN "isTrending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "trendingAt" TIMESTAMP(3);

CREATE INDEX "events_isTrending_status_trendingAt_idx" ON "events"("isTrending", "status", "trendingAt");
