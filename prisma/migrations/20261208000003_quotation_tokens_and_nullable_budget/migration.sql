-- Safe additive migration for quotation public acceptance, partial payments, and nullable unknown opportunity budget
ALTER TABLE "Opportunity"
  ALTER COLUMN "expectedValuePaise" DROP NOT NULL,
  ALTER COLUMN "expectedValuePaise" DROP DEFAULT;

ALTER TABLE "Quotation"
  ADD COLUMN IF NOT EXISTS "title" TEXT,
  ADD COLUMN IF NOT EXISTS "termsAndConditions" TEXT,
  ADD COLUMN IF NOT EXISTS "publicTokenHash" TEXT,
  ADD COLUMN IF NOT EXISTS "publicTokenExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "customerResponseNote" TEXT,
  ADD COLUMN IF NOT EXISTS "respondedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Quotation_publicTokenHash_key" ON "Quotation"("publicTokenHash");
