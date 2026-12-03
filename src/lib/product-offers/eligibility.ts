import "server-only";

import { Prisma } from "@/generated/prisma/client";

type Client = Pick<Prisma.TransactionClient, "$queryRaw">;

/** True when product is in approved catalogue brand access for this ACTIVE supplier. */
export async function isCatalogueProductEligible(
  client: Client,
  args: { companyId: string; supplierId: string; productId: string },
) {
  const rows = await client.$queryRaw<Array<{ productId: string }>>`
    SELECT p.id AS "productId"
    FROM "CompanyCatalogueItem" item
    JOIN "Product" p ON p.id = item."productId" AND p."companyId" = item."companyId"
      AND p.sku = item.sku AND p."isActive"
    JOIN "Brand" b ON b.id = p."brandId" AND b."companyId" = p."companyId"
    JOIN "Supplier" s ON s.id = ${args.supplierId} AND s."companyId" = p."companyId"
      AND s.status = 'ACTIVE'
    JOIN "SupplierCatalogueBrandAccess" access ON access."supplierId" = s.id
      AND access."brandId" = b.id AND access."companyId" = s."companyId"
      AND access.status = 'APPROVED'
    WHERE item."companyId" = ${args.companyId}
      AND p.id = ${args.productId}
      AND NOT EXISTS (
        SELECT 1 FROM "SupplierCatalogueSkuExclusion" x
        WHERE x."companyId" = p."companyId" AND x."supplierId" = s.id AND x."productId" = p.id
      )
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function latestSupplierCataloguePrice(
  client: Prisma.TransactionClient,
  args: { companyId: string; supplierId: string; productId: string },
) {
  return client.supplierCataloguePriceRevision.findFirst({
    where: {
      companyId: args.companyId,
      supplierId: args.supplierId,
      productId: args.productId,
    },
    orderBy: { revision: "desc" },
    select: { unitPrice: true },
  });
}
