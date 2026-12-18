-- Optional cash price request/answer, and the supplier's credit period on a PO.
-- All additive (default false / nullable, no backfill). DO NOT APPLY without explicit Neon development approval.
ALTER TABLE "RequestItem" ADD COLUMN "cashPriceRequested" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AvailabilityOffer" ADD COLUMN "cashPrice" DECIMAL(18,2);
ALTER TABLE "OrderItem" ADD COLUMN "isCashPrice" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PurchaseOrder" ADD COLUMN "creditDays" INTEGER;
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_creditDays_range" CHECK ("creditDays" IS NULL OR ("creditDays" >= 0 AND "creditDays" <= 365));
