import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { cache } from "react";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { companyPricesSchema } from "@/lib/integrations/cosmo/catalogue-schema";
import {
  coverageLabel,
  parseCoverageThreshold,
  stockCoverage,
} from "@/lib/osf-imports/stock-coverage";
import {
  attachOpenRequestsToBoardItems,
  listOpenRequestProductIds,
  listSuppliersWithOpenRequests,
} from "@/lib/osf-board/open-requests";
import type { OsfBoardOpenRequestInfo } from "@/lib/osf-board/open-requests-summary";
import { withServerTiming } from "@/lib/perf/server-timing";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";
import { isOsfPriorityStatus } from "@/lib/osf-board/osf-priorities";

export type { OsfBoardOpenRequestInfo };

/** Distinct brands present on the OSF board — one query per request. */
const listOsfBoardBrands = cache(async (companyId: string) => {
  const rows = await prisma.$queryRaw<Array<{ id: string; name: string }>>(
    Prisma.sql`
      SELECT DISTINCT b."id", b."name"
      FROM "OsfWorkingItem" w
      INNER JOIN "Brand" b
        ON b."id" = w."brandId" AND b."companyId" = w."companyId"
      WHERE w."companyId" = ${companyId}
        AND w."brandId" IS NOT NULL
      ORDER BY b."name" ASC, b."id" ASC
    `,
  );
  return rows;
});

const PAGE_SIZE = 40;

function boardWhere(args: {
  companyId: string;
  brandId: string;
  search: string;
  priority: string;
  productIds: string[] | null;
}): Prisma.OsfWorkingItemWhereInput {
  const and: Prisma.OsfWorkingItemWhereInput[] = [];
  if (args.search) {
    and.push({
      OR: [
        { sku: { contains: args.search, mode: "insensitive" } },
        { name: { contains: args.search, mode: "insensitive" } },
        { brandName: { contains: args.search, mode: "insensitive" } },
        { product: { barcode: { contains: args.search, mode: "insensitive" } } },
      ],
    });
  }
  if (args.priority) {
    and.push({
      OR: [
        { erp1Priority: { equals: args.priority, mode: "insensitive" } },
        { erp2Priority: { equals: args.priority, mode: "insensitive" } },
      ],
    });
  } else {
    // Default board: hide SKUs discontinued on every ERP that reports a priority
    // (matches Cosmo isDiscontinuedForOsf). Explicit priority=Discontinue still shows them.
    and.push({
      NOT: {
        AND: [
          {
            OR: [
              { erp1Priority: { equals: "Discontinue", mode: "insensitive" } },
              { erp1Priority: null },
              { erp1Priority: "" },
            ],
          },
          {
            OR: [
              { erp2Priority: { equals: "Discontinue", mode: "insensitive" } },
              { erp2Priority: null },
              { erp2Priority: "" },
            ],
          },
          {
            OR: [
              { erp1Priority: { equals: "Discontinue", mode: "insensitive" } },
              { erp2Priority: { equals: "Discontinue", mode: "insensitive" } },
            ],
          },
        ],
      },
    });
  }
  return {
    companyId: args.companyId,
    ...(args.brandId ? { brandId: args.brandId } : {}),
    ...(args.productIds ? { productId: { in: args.productIds } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

function mapSync(
  sync: {
    lastSuccessAt: Date | null;
    lastAttemptAt: Date | null;
    lastErrorCode: string | null;
    lastItemCount: number | null;
  } | null,
) {
  return sync
    ? {
        lastSuccessAt: sync.lastSuccessAt?.toISOString() ?? null,
        lastAttemptAt: sync.lastAttemptAt?.toISOString() ?? null,
        lastErrorCode: sync.lastErrorCode,
        lastItemCount: sync.lastItemCount,
      }
    : null;
}

function mapBoardRow(row: {
  id: string;
  sku: string;
  name: string;
  brandId: string | null;
  brandName: string;
  productId: string | null;
  erp1Priority: string | null;
  erp2Priority: string | null;
  rop: { toString(): string } | null;
  reorderQty: { toString(): string };
  stockOnHand: { toString(): string } | null;
  sourceUpdatedAt: Date;
  product: {
    id: string;
    barcode: string | null;
    companyCatalogueItem: { companyPrices: unknown } | null;
    catalogueMedia: {
      imageUrl: string | null;
      status: string;
      mappedSku: string | null;
    } | null;
  } | null;
}) {
  const stock = row.stockOnHand?.toString() ?? null;
  const rop = row.rop?.toString() ?? null;
  const coverage = stockCoverage(stock, rop);
  const media = row.product?.catalogueMedia;
  const photo =
    media?.status === "APPROVED" && media.mappedSku === row.sku
      ? catalogueImageUrl(media.imageUrl)
      : null;
  const prices =
    companyPricesSchema.safeParse(row.product?.companyCatalogueItem?.companyPrices)
      .data ?? {};
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.product?.barcode ?? null,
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
  };
}

async function hydrateBoardPage(companyId: string, pageIds: string[]) {
  if (pageIds.length === 0) return [];
  const rows = await prisma.osfWorkingItem.findMany({
    where: { companyId, id: { in: pageIds } },
    include: {
      product: {
        select: {
          id: true,
          barcode: true,
          companyCatalogueItem: { select: { companyPrices: true } },
          catalogueMedia: {
            select: { imageUrl: true, status: true, mappedSku: true },
          },
        },
      },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items = pageIds.flatMap((id) => {
    const row = byId.get(id);
    return row ? [mapBoardRow(row)] : [];
  });
  return attachOpenRequestsToBoardItems(companyId, items);
}

export async function listOsfBoard(raw: {
  q?: string;
  brandId?: string;
  supplierId?: string;
  priority?: string;
  coveragePct?: string;
  page?: string;
}) {
  return withServerTiming("listOsfBoard", async () => {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const { companyId } = user;
  const search = typeof raw.q === "string" ? raw.q.trim().slice(0, 100) : "";
  const brandId = typeof raw.brandId === "string" ? raw.brandId.trim().slice(0, 128) : "";
  const priorityRaw = typeof raw.priority === "string" ? raw.priority.trim().slice(0, 64) : "";
  const priority = isOsfPriorityStatus(priorityRaw) ? priorityRaw : "";
  const coverageThreshold = parseCoverageThreshold(raw.coveragePct ?? "");
  const pageNum = Number(raw.page);
  const page = Number.isSafeInteger(pageNum) ? Math.min(500, Math.max(1, pageNum)) : 1;
  const skip = (page - 1) * PAGE_SIZE;
  const supplierId = typeof raw.supplierId === "string" ? raw.supplierId.trim().slice(0, 128) : "";
  const [productIds, suppliers] = await Promise.all([
    supplierId ? listOpenRequestProductIds(companyId, supplierId) : null,
    listSuppliersWithOpenRequests(companyId),
  ]);
  const where = boardWhere({ companyId, brandId, search, priority, productIds });

  // PAGE_SIZE+1 avoids a full filtered COUNT(*) on every navigation.
  const fetchSize = PAGE_SIZE + 1;
  const brandsPromise = listOsfBoardBrands(companyId);
  const syncPromise = prisma.cosmoSyncState.findUnique({
    where: { companyId_purpose: { companyId, purpose: "OSF_WORKING_SET" } },
  });

  if (coverageThreshold) {
    // Matches isBelowCoverage: stock*100*scale < rop*value with known stock and rop > 0.
    const filterSql: Prisma.Sql[] = [Prisma.sql`"companyId" = ${companyId}`];
    if (brandId) filterSql.push(Prisma.sql`"brandId" = ${brandId}`);
    if (productIds) {
      filterSql.push(productIds.length ? Prisma.sql`"productId" IN (${Prisma.join(productIds)})` : Prisma.sql`FALSE`);
    }
    if (search) {
      const like = `%${search}%`;
      filterSql.push(Prisma.sql`(
        "sku" ILIKE ${like}
        OR "name" ILIKE ${like}
        OR "brandName" ILIKE ${like}
        OR EXISTS (
          SELECT 1 FROM "Product" p
          WHERE p."id" = "OsfWorkingItem"."productId"
            AND p."companyId" = "OsfWorkingItem"."companyId"
            AND p."barcode" ILIKE ${like}
        )
      )`);
    }
    if (priority) {
      filterSql.push(Prisma.sql`(
        lower("erp1Priority") = lower(${priority})
        OR lower("erp2Priority") = lower(${priority})
      )`);
    }
    const coverageScale = Number(coverageThreshold.scale);
    const coverageValue = Number(coverageThreshold.value);
    filterSql.push(Prisma.sql`
      "stockOnHand" IS NOT NULL
      AND "rop" IS NOT NULL
      AND "rop" > 0
      AND "stockOnHand" * 100 * ${coverageScale} < "rop" * ${coverageValue}
    `);
    const whereSql = Prisma.join(filterSql, " AND ");

    const [idRows, brands, sync] = await Promise.all([
      prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id"
        FROM "OsfWorkingItem"
        WHERE ${whereSql}
        ORDER BY "brandName" ASC, "name" ASC, "sku" ASC
        LIMIT ${fetchSize} OFFSET ${skip}
      `),
      brandsPromise,
      syncPromise,
    ]);

    const hasMore = idRows.length > PAGE_SIZE;
    const pageIds = idRows.slice(0, PAGE_SIZE).map((row) => row.id);
    const items = await hydrateBoardPage(companyId, pageIds);
    const shown = skip + items.length;

    return {
      companyId,
      brands,
      suppliers,
      supplierId,
      sync: mapSync(sync),
      page,
      hasMore,
      items,
      /** Exact total when known; null when more pages exist (COUNT skipped). */
      totalMatching: hasMore ? null : shown,
      matchingLabel: hasMore
        ? `${shown}+ matching items`
        : `${shown} matching item${shown === 1 ? "" : "s"}`,
      q: search,
      brandId,
      priority,
      coveragePct: String(raw.coveragePct).trim(),
    };
  }

  const [rows, brands, sync] = await Promise.all([
    prisma.osfWorkingItem.findMany({
      where,
      orderBy: [{ brandName: "asc" }, { name: "asc" }, { sku: "asc" }],
      skip,
      take: fetchSize,
      include: {
        product: {
          select: {
            id: true,
            barcode: true,
            companyCatalogueItem: { select: { companyPrices: true } },
            catalogueMedia: {
              select: { imageUrl: true, status: true, mappedSku: true },
            },
          },
        },
      },
    }),
    brandsPromise,
    syncPromise,
  ]);

  const hasMore = rows.length > PAGE_SIZE;
  const pageRows = rows.slice(0, PAGE_SIZE);
  const shown = skip + pageRows.length;
  const items = await attachOpenRequestsToBoardItems(
    companyId,
    pageRows.map(mapBoardRow),
  );

  return {
    companyId,
    brands,
    suppliers,
    supplierId,
    sync: mapSync(sync),
    page,
    hasMore,
    items,
    totalMatching: hasMore ? null : shown,
    matchingLabel: hasMore
      ? `${shown}+ matching items`
      : `${shown} matching item${shown === 1 ? "" : "s"}`,
    q: search,
    brandId,
    priority,
    coveragePct: "",
  };
  });
}

export type OsfBoardSupplierRow = {
  supplierId: string;
  name: string;
  cosmoSupplierCode: string | null;
  unitPrice: string | null;
  moq: string | null;
  pricedAt: string | null;
  source: "catalogue" | "registered";
};

/**
 * List ACTIVE suppliers allowed for this SKU's brand.
 * Eligibility matches purchasing brand rules used on distribute:
 * supportsAllBrands OR SupplierBrand membership for the product brand.
 * Catalogue price revisions enrich the row when present (optional).
 */
export type OsfBoardBucketDisplayRow = {
  workingItemId: string;
  sku: string;
  name: string;
  brandName: string;
  reorderQty: string;
  productId: string | null;
  photo: string | null;
  rop: string | null;
  stockOnHand: string | null;
  priorityLabel: string | null;
  openRequest: OsfBoardOpenRequestInfo | null;
  onOrderQty: string;
};

/** Hydrate bucket cards with live board photo / ROP / stock / priority / open requests. */
export async function listOsfBoardBucketDisplay(
  workingItemIds: string[],
): Promise<OsfBoardBucketDisplayRow[]> {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const ids = [...new Set(workingItemIds.map((id) => id.trim()).filter(Boolean))].slice(0, 100);
  if (!ids.length) return [];

  const rows = await hydrateBoardPage(user.companyId, ids);
  return rows.map((row) => {
    const priorityLabel = [row.erp1Priority, row.erp2Priority].filter(Boolean).join(" / ") || null;
    return {
      workingItemId: row.id,
      sku: row.sku,
      name: row.name,
      brandName: row.brandName,
      reorderQty: row.reorderQty,
      productId: row.productId,
      photo: row.photo,
      rop: row.rop,
      stockOnHand: row.stockOnHand,
      priorityLabel,
      openRequest: row.openRequest,
      onOrderQty: row.onOrderQty,
    };
  });
}

export async function listRecentSuppliersForSku(sku: string): Promise<OsfBoardSupplierRow[]> {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const { companyId } = user;
  const normalized = sku.trim().slice(0, 200);
  if (!normalized) return [];

  const product = await prisma.product.findFirst({
    where: { companyId, sku: normalized, isActive: true },
    select: { id: true, brandId: true },
  });

  let brandId = product?.brandId ?? null;
  let productId = product?.id ?? null;
  if (!brandId) {
    const boardItem = await prisma.osfWorkingItem.findFirst({
      where: { companyId, sku: normalized },
      select: { brandId: true, productId: true },
    });
    brandId = boardItem?.brandId ?? null;
    productId = productId ?? boardItem?.productId ?? null;
  }
  if (!brandId) return [];

  const eligible = await prisma.supplier.findMany({
    where: {
      companyId,
      status: "ACTIVE",
      // Unlinked suppliers cannot be ordered from, so they are not offered on the board.
      externalId: { not: null },
      ...(productId ? { catalogueExclusions: { none: { productId } } } : {}),
      OR: [
        { supportsAllBrands: true },
        { brands: { some: { brandId } } },
      ],
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 50,
    select: {
      id: true,
      name: true,
      cosmoSupplierCode: true,
    },
  });
  if (!eligible.length) return [];

  const priceBySupplier = new Map<
    string,
    { unitPrice: string; moq: string | null; pricedAt: string }
  >();
  if (productId) {
    const revisions = await prisma.supplierCataloguePriceRevision.findMany({
      where: {
        companyId,
        productId,
        supplierId: { in: eligible.map((row) => row.id) },
      },
      orderBy: [{ createdAt: "desc" }],
      distinct: ["supplierId"],
      select: {
        supplierId: true,
        unitPrice: true,
        moq: true,
        createdAt: true,
      },
    });
    for (const row of revisions) {
      priceBySupplier.set(row.supplierId, {
        unitPrice: row.unitPrice.toString(),
        moq: row.moq?.toString() ?? null,
        pricedAt: row.createdAt.toISOString(),
      });
    }
  }

  return eligible.map((row): OsfBoardSupplierRow => {
    const price = priceBySupplier.get(row.id);
    return {
      supplierId: row.id,
      name: row.name,
      cosmoSupplierCode: row.cosmoSupplierCode,
      unitPrice: price?.unitPrice ?? null,
      moq: price?.moq ?? null,
      pricedAt: price?.pricedAt ?? null,
      source: price ? "catalogue" : "registered",
    };
  });
}
