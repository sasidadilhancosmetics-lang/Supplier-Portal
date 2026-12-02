import "server-only";

import { AuthorizationError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import {
  historyQuerySchema,
  lookupPurchaseHistory,
} from "@/lib/integrations/cosmo/purchase-history";
import { requireRequirementReadAccess } from "@/lib/requirements/access";

type CataloguePrice = {
  supplierId: string;
  supplierName: string;
  unitPrice: string;
  currencyCode: string;
  unitOfMeasure: string | null;
  moq: string | null;
  createdAt: Date;
};

async function erpInstancesForBoardSku(companyId: string, sku: string): Promise<string[]> {
  const imports = await prisma.osfImport.findMany({
    where: {
      companyId,
      contractVersion: "cosmo-osf-push.v1",
      status: { not: "FAILED" },
    },
    orderBy: [{ receivedAt: "desc" }],
    take: 12,
    select: { payload: true },
  });

  for (const row of imports) {
    const payload = row.payload;
    if (!payload || typeof payload !== "object" || !("items" in payload)) continue;
    const items = (payload as { items?: unknown }).items;
    if (!Array.isArray(items)) continue;
    for (const raw of items) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as {
        sku?: unknown;
        snapshot?: { columns?: Array<{ erpInstanceId?: unknown; itemCode?: unknown }> };
      };
      if (typeof item.sku !== "string" || item.sku !== sku) continue;
      const columns = item.snapshot?.columns;
      if (!Array.isArray(columns)) continue;
      const ids = [
        ...new Set(
          columns
            .filter((col) => col?.itemCode === sku && typeof col.erpInstanceId === "string")
            .map((col) => col.erpInstanceId as string),
        ),
      ];
      if (ids.length) return ids;
    }
  }
  return [];
}

/**
 * ERP purchase history for an OSF board SKU (Cosmo lookup).
 * Instance IDs come from the latest Cosmo Send snapshot columns for that SKU.
 */
export async function getOsfBoardPurchaseHistory(skuRaw: string, rawQuery: unknown) {
  const user = await requireRequirementReadAccess();
  const sku = skuRaw.trim().slice(0, 200);
  if (!sku) throw new AuthorizationError("NOT_FOUND");

  const boardItem = await prisma.osfWorkingItem.findFirst({
    where: { companyId: user.companyId, sku },
    select: { sku: true, name: true, productId: true },
  });
  if (!boardItem) throw new AuthorizationError("NOT_FOUND");

  const product =
    boardItem.productId != null
      ? await prisma.product.findFirst({
          where: { id: boardItem.productId, companyId: user.companyId },
          select: { id: true, name: true, sku: true },
        })
      : await prisma.product.findFirst({
          where: { companyId: user.companyId, sku },
          select: { id: true, name: true, sku: true },
        });

  const productView = product ?? {
    id: boardItem.productId ?? boardItem.sku,
    name: boardItem.name,
    sku: boardItem.sku,
  };

  const instances = await erpInstancesForBoardSku(user.companyId, sku);
  const prices = product
    ? await prisma.$queryRaw<CataloguePrice[]>`
        SELECT DISTINCT ON (r."supplierId")
          r."supplierId", s.name AS "supplierName", r."unitPrice"::text, r."currencyCode",
          r."unitOfMeasure", r.moq::text, r."createdAt"
        FROM "SupplierCataloguePriceRevision" r
        JOIN "Supplier" s ON s.id = r."supplierId" AND s."companyId" = r."companyId"
        WHERE r."companyId" = ${user.companyId} AND r."productId" = ${product.id}
        ORDER BY r."supplierId", r.revision DESC
      `
    : [];

  const query = historyQuerySchema.safeParse(rawQuery);
  const instance = query.success ? query.data.instanceId : null;
  const result = !query.success
    ? ({ status: "INVALID_FILTER" } as const)
    : !instances.length
      ? ({ status: "MAPPING_UNAVAILABLE" } as const)
      : !instance
        ? ({ status: "SELECT_INSTANCE" } as const)
        : !instances.includes(instance)
          ? ({ status: "MAPPING_UNAVAILABLE" } as const)
          : await lookupPurchaseHistory(user.companyId, {
              instanceId: instance,
              sku,
              itemCode: sku,
              from: query.data.from,
              to: query.data.to,
              erpCompany: query.data.erpCompany,
              offset: query.data.offset ?? 0,
            });

  return { product: productView, instances, prices, result };
}
