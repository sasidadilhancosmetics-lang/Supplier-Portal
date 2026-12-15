-- New-item offers: supplier-typed brand/barcode, and an ACCEPTED status
-- (accept no longer creates a PO; placing the PO is a separate step).
ALTER TABLE "ProductOfferItem" ADD COLUMN "proposedBrandName" TEXT;
ALTER TABLE "ProductOfferItem" ADD COLUMN "proposedBarcode" TEXT;
ALTER TYPE "ProductOfferStatus" ADD VALUE 'ACCEPTED';
