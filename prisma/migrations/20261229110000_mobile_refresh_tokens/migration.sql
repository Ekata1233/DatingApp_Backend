ALTER TABLE "UserSession" ADD COLUMN "refreshTokenHash" TEXT;
CREATE UNIQUE INDEX "UserSession_refreshTokenHash_key" ON "UserSession"("refreshTokenHash");
