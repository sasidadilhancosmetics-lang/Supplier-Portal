-- OSF working-set board + Cosmo supplier code + sync health.
-- Do not apply until explicitly approved (Neon development only).

BEGIN;

ALTER TABLE "Supplier"
  ADD COLUMN "cosmoSupplierCode" TEXT;

CREATE UNIQUE INDEX "Supplier_companyId_cosmoSupplierCode_key"
  ON "Supplier" ("companyId", "cosmoSupplierCode");

CREATE INDEX "Supplier_cosmoSupplierCode_idx"
  ON "Supplier" ("cosmoSupplierCode");

CREATE TABLE "OsfWorkingItem" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "cosmoProductItemId" TEXT,
  "name" TEXT NOT NULL,
  "brandName" TEXT NOT NULL,
  "brandId" TEXT,
  "productId" TEXT,
  "erp1Priority" TEXT,
  "erp2Priority" TEXT,
  "rop" DECIMAL(18, 4),
  "reorderQty" DECIMAL(18, 4) NOT NULL,
  "stockOnHand" DECIMAL(18, 4),
  "sourceUpdatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OsfWorkingItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OsfWorkingItem_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "OsfWorkingItem_brandId_companyId_fkey"
    FOREIGN KEY ("brandId", "companyId") REFERENCES "Brand" ("id", "companyId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "OsfWorkingItem_productId_companyId_fkey"
    FOREIGN KEY ("productId", "companyId") REFERENCES "Product" ("id", "companyId")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "OsfWorkingItem_companyId_sku_key"
  ON "OsfWorkingItem" ("companyId", "sku");
CREATE INDEX "OsfWorkingItem_companyId_brandId_idx"
  ON "OsfWorkingItem" ("companyId", "brandId");
CREATE INDEX "OsfWorkingItem_companyId_sourceUpdatedAt_idx"
  ON "OsfWorkingItem" ("companyId", "sourceUpdatedAt");

CREATE TABLE "CosmoSyncState" (
  "companyId" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "lastSuccessAt" TIMESTAMP(3),
  "lastAttemptAt" TIMESTAMP(3),
  "lastErrorCode" TEXT,
  "lastItemCount" INTEGER,
  "checkpoint" JSONB,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CosmoSyncState_pkey" PRIMARY KEY ("companyId", "purpose"),
  CONSTRAINT "CosmoSyncState_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMIT;
