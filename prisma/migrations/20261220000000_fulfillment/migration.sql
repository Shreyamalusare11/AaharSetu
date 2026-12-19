BEGIN;
ALTER TABLE "Organization" ADD COLUMN "reviewedBy" UUID REFERENCES "User"("id") ON DELETE SET NULL,
 ADD COLUMN "reviewedAt" TIMESTAMPTZ(6), ADD COLUMN "reviewNotes" VARCHAR(500);
ALTER TABLE "FoodDonation" ADD COLUMN "safetyHold" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "rejected" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Delivery" ADD COLUMN "selfPickup" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "proofHash" TEXT, ADD COLUMN "proofExpiry" TIMESTAMPTZ(6),
 ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "inspected" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "Delivery_claimId_key" ON "Delivery"("claimId");
CREATE UNIQUE INDEX "Distribution_claimId_key" ON "Distribution"("claimId");
ALTER TABLE "Review" ADD COLUMN "deliveryId" UUID REFERENCES "Delivery"("id") ON DELETE RESTRICT;
CREATE UNIQUE INDEX "Review_deliveryId_authorId_subjectUserId_key" ON "Review"("deliveryId","authorId","subjectUserId");
COMMIT;
