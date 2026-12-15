-- Company expected delivery day on supplier requests. Nullable, no backfill.
ALTER TABLE "SupplierRequest" ADD COLUMN "expectedDeliveryAt" TIMESTAMP(3);
