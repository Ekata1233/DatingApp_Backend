CREATE TABLE "organizer_follows" (
    "userId" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "businessId" UUID NOT NULL REFERENCES "business_details"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("userId", "businessId")
);

CREATE INDEX "organizer_follows_businessId_idx" ON "organizer_follows"("businessId");
