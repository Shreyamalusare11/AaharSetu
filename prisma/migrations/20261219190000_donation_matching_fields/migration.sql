-- Additive donation listing metadata and claim idempotency support.
CREATE TYPE "DietClassification" AS ENUM ('VEGETARIAN', 'NON_VEGETARIAN', 'UNKNOWN');

ALTER TABLE "FoodDonation"
  ADD COLUMN "photoUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "dietClassification" "DietClassification" NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "storageDetails" VARCHAR(1000) NOT NULL DEFAULT 'Not specified',
  ADD COLUMN "allergens" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "safetyDeclarationAccepted" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "allergenDeclarationAccepted" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "Claim" ADD COLUMN "idempotencyKey" VARCHAR(128);
UPDATE "Claim" SET "idempotencyKey" = 'legacy:' || "id"::text WHERE "idempotencyKey" IS NULL;
ALTER TABLE "Claim" ALTER COLUMN "idempotencyKey" SET NOT NULL;
CREATE UNIQUE INDEX "Claim_userId_idempotencyKey_key" ON "Claim"("userId", "idempotencyKey");
