-- Admin-only Cosmo stock snapshot on standing catalogue items.
-- Do not apply until explicitly approved (Neon development only).

BEGIN;

ALTER TABLE "CompanyCatalogueItem"
  ADD COLUMN "stockOnHand" DECIMAL(18, 4),
  ADD COLUMN "stockObservedAt" TIMESTAMP(3);

COMMIT;
