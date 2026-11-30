BEGIN;

ALTER TABLE "IntegrationCredential"
  ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'OSF_REQUIREMENTS';

CREATE UNIQUE INDEX "Brand_id_companyId_key" ON "Brand" ("id", "companyId");

CREATE TABLE "CompanyCatalogueItem" (
  "companyId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "cosmoCompanyId" TEXT NOT NULL,
  "cosmoProductItemId" TEXT NOT NULL,
  "sourceUpdatedAt" TIMESTAMP(3) NOT NULL,
  "companyPrices" JSONB NOT NULL,
  CONSTRAINT "CompanyCatalogueItem_pkey" PRIMARY KEY ("productId", "companyId"),
  CONSTRAINT "CompanyCatalogueItem_productId_companyId_fkey"
    FOREIGN KEY ("productId", "companyId") REFERENCES "Product" ("id", "companyId")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CompanyCatalogueItem_companyId_sku_key"
  ON "CompanyCatalogueItem" ("companyId", "sku");
CREATE UNIQUE INDEX "CompanyCatalogueItem_source_key"
  ON "CompanyCatalogueItem" ("companyId", "cosmoCompanyId", "cosmoProductItemId");

CREATE TYPE "SupplierCatalogueBrandStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "SupplierCatalogueBrandAccess" (
  "companyId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "brandId" TEXT NOT NULL,
  "status" "SupplierCatalogueBrandStatus" NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupplierCatalogueBrandAccess_pkey" PRIMARY KEY ("companyId", "supplierId", "brandId"),
  CONSTRAINT "SupplierCatalogueBrandAccess_supplierId_companyId_fkey"
    FOREIGN KEY ("supplierId", "companyId") REFERENCES "Supplier" ("id", "companyId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SupplierCatalogueBrandAccess_brandId_companyId_fkey"
    FOREIGN KEY ("brandId", "companyId") REFERENCES "Brand" ("id", "companyId")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "SupplierCatalogueBrandAccess_companyId_brandId_idx"
  ON "SupplierCatalogueBrandAccess" ("companyId", "brandId");

COMMIT;
