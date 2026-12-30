ALTER TABLE "event_partners"
  ADD COLUMN "refreshTokenHash" TEXT,
  ADD COLUMN "refreshTokenExpiresAt" TIMESTAMP(3),
  ADD COLUMN "refreshRole" TEXT,
  ADD COLUMN "refreshBusinessId" UUID;

CREATE UNIQUE INDEX "event_partners_refreshTokenHash_key"
  ON "event_partners"("refreshTokenHash");
