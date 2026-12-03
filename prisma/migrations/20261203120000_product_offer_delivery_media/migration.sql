-- Supplier product offers: Immediate delivery flag + private offer photo bytes.
-- PREPARED ONLY — do not apply until explicit owner approval on Neon development.

ALTER TABLE "ProductOfferItem"
  ADD COLUMN IF NOT EXISTS "deliveryImmediate" BOOLEAN NOT NULL DEFAULT false;

-- Enforce Immediate XOR calendar date at the application layer; DB stays permissive.

CREATE TABLE IF NOT EXISTS "ProductOfferMedia" (
  "id" TEXT NOT NULL,
  "productOfferItemId" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "bytes" BYTEA NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductOfferMedia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProductOfferMedia_productOfferItemId_key"
  ON "ProductOfferMedia"("productOfferItemId");

CREATE UNIQUE INDEX IF NOT EXISTS "ProductOfferMedia_productOfferItemId_supplierId_companyId_key"
  ON "ProductOfferMedia"("productOfferItemId", "supplierId", "companyId");

CREATE INDEX IF NOT EXISTS "ProductOfferMedia_companyId_idx"
  ON "ProductOfferMedia"("companyId");

CREATE INDEX IF NOT EXISTS "ProductOfferMedia_supplierId_idx"
  ON "ProductOfferMedia"("supplierId");

CREATE UNIQUE INDEX IF NOT EXISTS "ProductOfferItem_id_supplierId_companyId_key"
  ON "ProductOfferItem"("id", "supplierId", "companyId");

CREATE INDEX IF NOT EXISTS "ProductOfferItem_proposedBrandId_idx"
  ON "ProductOfferItem"("proposedBrandId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProductOfferItem_proposedBrandId_fkey'
  ) THEN
    ALTER TABLE "ProductOfferItem"
      ADD CONSTRAINT "ProductOfferItem_proposedBrandId_fkey"
      FOREIGN KEY ("proposedBrandId") REFERENCES "Brand"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProductOfferMedia_productOfferItemId_supplierId_companyId_fkey'
  ) THEN
    ALTER TABLE "ProductOfferMedia"
      ADD CONSTRAINT "ProductOfferMedia_productOfferItemId_supplierId_companyId_fkey"
      FOREIGN KEY ("productOfferItemId", "supplierId", "companyId")
      REFERENCES "ProductOfferItem"("id", "supplierId", "companyId")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
