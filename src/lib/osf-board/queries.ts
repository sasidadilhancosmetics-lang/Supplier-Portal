import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { companyPricesSchema } from "@/lib/integrations/cosmo/catalogue-schema";
import {
  coverageLabel,
  parseCoverageThreshold,
  stockCoverage,
} from "@/lib/osf-imports/stock-coverage";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";
import { isOsfPriorityStatus } from "@/lib/osf-board/osf-priorities";

const PAGE_SIZE = 40;

function boardWhere(args: {
  companyId: string;
  brandId: string;
  search: string;
  priority: string;
}): Prisma.OsfWorkingItemWhereInput {
  const and: Prisma.OsfWorkingItemWhereInput[] = [];
  if (args.search) {
    and.push({
      OR: [
        { sku: { contains: args.search, mode: "insensitive" } },
        { name: { contains: args.search, mode: "insensitive" } },
        { brandName: { contains: args.search, mode: "insensitive" } },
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
  }
  return {
    companyId: args.companyId,
    ...(args.brandId ? { brandId: args.brandId } : {}),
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
          companyCatalogueItem: { select: { companyPrices: true } },
          catalogueMedia: {
            select: { imageUrl: true, status: true, mappedSku: true },
          },
        },
      },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return pageIds.flatMap((id) => {
    const row = byId.get(id);
    return row ? [mapBoardRow(row)] : [];
  });
}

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
  const skip = (page - 1) * PAGE_SIZE;
  const where = boardWhere({ companyId, brandId, search, priority });

  const brandsPromise = prisma.brand.findMany({
    where: { companyId, osfWorkingItems: { some: { companyId } } },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const syncPromise = prisma.cosmoSyncState.findUnique({
    where: { companyId_purpose: { companyId, purpose: "OSF_WORKING_SET" } },
  });

  if (coverageThreshold) {
    // Matches isBelowCoverage: stock*100*scale < rop*value with known stock and rop > 0.
    const filterSql: Prisma.Sql[] = [Prisma.sql`"companyId" = ${companyId}`];
    if (brandId) filterSql.push(Prisma.sql`"brandId" = ${brandId}`);
    if (search) {
      const like = `%${search}%`;
      filterSql.push(Prisma.sql`(
        "sku" ILIKE ${like}
        OR "name" ILIKE ${like}
        OR "brandName" ILIKE ${like}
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

    const [countRows, idRows, brands, sync] = await Promise.all([
      prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*)::bigint AS count
        FROM "OsfWorkingItem"
        WHERE ${whereSql}
      `),
      prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id"
        FROM "OsfWorkingItem"
        WHERE ${whereSql}
        ORDER BY "brandName" ASC, "name" ASC, "sku" ASC
        LIMIT ${PAGE_SIZE} OFFSET ${skip}
      `),
      brandsPromise,
      syncPromise,
    ]);

    const totalMatching = Number(countRows[0]?.count ?? 0);
    const pageIds = idRows.map((row) => row.id);
    const items = await hydrateBoardPage(companyId, pageIds);

    return {
      brands,
      sync: mapSync(sync),
      page,
      hasMore: totalMatching > skip + PAGE_SIZE,
      items,
      totalMatching,
      q: search,
      brandId,
      priority,
      coveragePct: String(raw.coveragePct).trim(),
    };
  }

  const [totalMatching, rows, brands, sync] = await Promise.all([
    prisma.osfWorkingItem.count({ where }),
    prisma.osfWorkingItem.findMany({
      where,
      orderBy: [{ brandName: "asc" }, { name: "asc" }, { sku: "asc" }],
      skip,
      take: PAGE_SIZE,
      include: {
        product: {
          select: {
            id: true,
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

  return {
    brands,
    sync: mapSync(sync),
    page,
    hasMore: totalMatching > skip + PAGE_SIZE,
    items: rows.map(mapBoardRow),
    totalMatching,
    q: search,
    brandId,
    priority,
    coveragePct: "",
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
