-- Cosmo supplier directory for Admin mapping (does not create Portal Supplier accounts).
CREATE TABLE "CosmoSupplierDirectoryEntry" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "cosmoSupplierId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactNumber" TEXT,
    "email" TEXT,
    "address" TEXT,
    "sourceUpdatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CosmoSupplierDirectoryEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CosmoSupplierDirectoryEntry_companyId_cosmoSupplierId_key"
  ON "CosmoSupplierDirectoryEntry"("companyId", "cosmoSupplierId");

CREATE UNIQUE INDEX "CosmoSupplierDirectoryEntry_companyId_code_key"
  ON "CosmoSupplierDirectoryEntry"("companyId", "code");

CREATE INDEX "CosmoSupplierDirectoryEntry_companyId_name_idx"
  ON "CosmoSupplierDirectoryEntry"("companyId", "name");

CREATE INDEX "CosmoSupplierDirectoryEntry_companyId_sourceUpdatedAt_idx"
  ON "CosmoSupplierDirectoryEntry"("companyId", "sourceUpdatedAt");

ALTER TABLE "CosmoSupplierDirectoryEntry"
  ADD CONSTRAINT "CosmoSupplierDirectoryEntry_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
