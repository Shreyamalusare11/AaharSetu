BEGIN;
ALTER TABLE "Credential"
  ADD COLUMN "resetHash" CHAR(64),
  ADD COLUMN "resetExpiresAt" TIMESTAMPTZ(6),
  ADD CONSTRAINT "Credential_reset_pair" CHECK (("resetHash" IS NULL) = ("resetExpiresAt" IS NULL));
CREATE UNIQUE INDEX "Credential_resetHash_key" ON "Credential"("resetHash");
COMMIT;
