import "server-only";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { companyPricesSchema } from "@/lib/integrations/cosmo/catalogue-schema";
import {
  isBelowCoverage,
  parseCoverageThreshold,
  stockCoverage,
  coverageLabel,
} from "@/lib/osf-imports/stock-coverage";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";
import { isOsfPriorityStatus } from "@/lib/osf-board/osf-priorities";

export async function listOsfBoard(raw: {
  q?: string;
  brandId?: string;
  priority?: string;
  coveragePct?: string;
  page?: string;
}) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const { companyId } = user;
  const search = typeof raw.q === "string" ? raw.q.trim().slice(0, 100) : "";
  const brandId = typeof raw.brandId === "string" ? raw.brandId.trim().slice(0, 128) : "";
  const priorityRaw = typeof raw.priority === "string" ? raw.priority.trim().slice(0, 64) : "";
  const priority = isOsfPriorityStatus(priorityRaw) ? priorityRaw : "";
  const coverageThreshold = parseCoverageThreshold(raw.coveragePct ?? "");
  const pageNum = Number(raw.page);
  const page = Number.isSafeInteger(pageNum) ? Math.min(500, Math.max(1, pageNum)) : 1;
  const pageSize = 40;

  const [rows, brands, sync] = await Promise.all([
    prisma.osfWorkingItem.findMany({
      where: {
        companyId,
        ...(brandId ? { brandId } : {}),
        ...(search ? {
          OR: [
            { sku: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } },
            { brandName: { contains: search, mode: "insensitive" } },
          ],
        } : {}),
        ...(priority ? {
          OR: [
            { erp1Priority: { equals: priority, mode: "insensitive" } },
            { erp2Priority: { equals: priority, mode: "insensitive" } },
          ],
        } : {}),
      },
      orderBy: [{ brandName: "asc" }, { name: "asc" }, { sku: "asc" }],
      include: {
        product: {
          select: {
            id: true,
            companyCatalogueItem: { select: { companyPrices: true } },
            catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
          },
        },
      },
    }),
    prisma.brand.findMany({
      where: { companyId, osfWorkingItems: { some: { companyId } } },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.cosmoSyncState.findUnique({
      where: { companyId_purpose: { companyId, purpose: "OSF_WORKING_SET" } },
    }),
  ]);

  const mapped = rows.flatMap((row) => {
    const stock = row.stockOnHand?.toString() ?? null;
    const rop = row.rop?.toString() ?? null;
    const coverage = stockCoverage(stock, rop);
    if (coverageThreshold && !isBelowCoverage(coverage, coverageThreshold)) return [];
    const media = row.product?.catalogueMedia;
    const photo =
      media?.status === "APPROVED" && media.mappedSku === row.sku
        ? catalogueImageUrl(media.imageUrl)
        : null;
    const prices = companyPricesSchema.safeParse(row.product?.companyCatalogueItem?.companyPrices).data ?? {};
    return [{
      id: row.id,
      sku: row.sku,
      name: row.name,
      brandId: row.brandId,
      brandName: row.brandName,
      productId: row.productId,
      erp1Priority: row.erp1Priority,
      erp2Priority: row.erp2Priority,
      rop,
      reorderQty: row.reorderQty.toString(),
      stockOnHand: stock,
      coverageLabel: coverageLabel(coverage),
      prices,
      photo,
      sourceUpdatedAt: row.sourceUpdatedAt.toISOString(),
    }];
  });

  const start = (page - 1) * pageSize;
  return {
    brands,
    sync: sync
      ? {
          lastSuccessAt: sync.lastSuccessAt?.toISOString() ?? null,
          lastAttemptAt: sync.lastAttemptAt?.toISOString() ?? null,
          lastErrorCode: sync.lastErrorCode,
          lastItemCount: sync.lastItemCount,
        }
      : null,
    page,
    hasMore: mapped.length > start + pageSize,
    items: mapped.slice(start, start + pageSize),
    totalMatching: mapped.length,
    q: search,
    brandId,
    priority,
    coveragePct: coverageThreshold ? String(raw.coveragePct).trim() : "",
  };
}

export async function listRecentSuppliersForSku(sku: string) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const { companyId } = user;
  const normalized = sku.trim().slice(0, 200);
  if (!normalized) return [];

  const product = await prisma.product.findFirst({
    where: { companyId, sku: normalized },
    select: { id: true },
  });
  if (!product) return [];

  const revisions = await prisma.supplierCataloguePriceRevision.findMany({
    where: { companyId, productId: product.id },
    orderBy: [{ createdAt: "desc" }],
    distinct: ["supplierId"],
    take: 12,
    select: {
      supplierId: true,
      unitPrice: true,
      moq: true,
      createdAt: true,
      supplier: {
        select: {
          id: true,
          name: true,
          status: true,
          cosmoSupplierCode: true,
          externalId: true,
        },
      },
    },
  });

  return revisions
    .filter((row) => row.supplier.status === "ACTIVE")
    .map((row) => ({
      supplierId: row.supplier.id,
      name: row.supplier.name,
      cosmoSupplierCode: row.supplier.cosmoSupplierCode,
      unitPrice: row.unitPrice.toString(),
      moq: row.moq?.toString() ?? null,
      pricedAt: row.createdAt.toISOString(),
      source: "catalogue" as const,
    }));
}
