BEGIN;
CREATE TABLE "DonationPhoto" (
  "id" UUID NOT NULL PRIMARY KEY,
  "bytes" BYTEA NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "FoodDonation_donorId_createdAt_idx" ON "FoodDonation" ("donorId","createdAt");
CREATE INDEX "NGORequirement_organizationId_createdAt_idx" ON "NGORequirement" ("organizationId","createdAt");
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification" ("userId","createdAt");
CREATE INDEX "Claim_userId_createdAt_idx" ON "Claim" ("userId","createdAt");
COMMIT;
