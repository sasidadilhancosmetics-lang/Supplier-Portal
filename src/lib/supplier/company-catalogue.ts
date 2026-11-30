import "server-only";

import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { companyPricesSchema } from "@/lib/integrations/cosmo/catalogue-schema";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";

const PAGE_SIZE = 25;

const catalogueScope = (companyId: string) => ({
  companyId,
  companyCatalogueItem: { isNot: null },
});

function approvedPhoto(
  sku: string | null,
  catalogueMedia: { imageUrl: string | null; status: string; mappedSku: string } | null | undefined,
) {
  return sku && catalogueMedia?.status === "APPROVED" && catalogueMedia.mappedSku === sku
    ? catalogueImageUrl(catalogueMedia.imageUrl)
    : null;
}

function mapCatalogueItem(row: {
  id: string;
  name: string;
  sku: string | null;
  brand: { name: string };
  companyCatalogueItem: {
    companyPrices: unknown;
    stockOnHand: { toString(): string } | null;
    stockObservedAt: Date | null;
  } | null;
  catalogueMedia: { imageUrl: string | null; status: string; mappedSku: string } | null;
}) {
  const stockOnHand = row.companyCatalogueItem?.stockOnHand?.toString() ?? null;
  return {
    id: row.id,
    name: row.name,
    sku: row.sku ?? "",
    brand: row.brand,
    prices: companyPricesSchema.safeParse(row.companyCatalogueItem?.companyPrices).data ?? {},
    stockOnHand,
    stockObservedAt: row.companyCatalogueItem?.stockObservedAt?.toISOString() ?? null,
    photo: approvedPhoto(row.sku, row.catalogueMedia),
  };
}

/** Brands that have at least one Cosmo catalogue item (Admin Brands → Items index). */
export async function listCompanyCatalogueBrands(search = "") {
  const { companyId } = await requireAdmin();
  const scope = catalogueScope(companyId);
  const q = search.trim().slice(0, 100);
  const brands = await prisma.brand.findMany({
    where: {
      companyId,
      products: { some: scope },
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    },
    select: {
      id: true,
      name: true,
      products: {
        where: scope,
        select: {
          sku: true,
          catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: 1,
      },
      _count: {
        select: {
          products: { where: scope },
        },
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });

  return brands.map(({ products, _count, ...brand }) => ({
    ...brand,
    itemCount: _count.products,
    photo: products[0] ? approvedPhoto(products[0].sku, products[0].catalogueMedia) : null,
  }));
}

export async function listCompanyCatalogue(search: string, page: number, brandId = "") {
  const { companyId } = await requireAdmin();
  const scope = catalogueScope(companyId);
  const [rows, brands] = await Promise.all([
    prisma.product.findMany({
      where: {
        ...scope,
        ...(brandId ? { brandId } : {}),
        ...(search ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { sku: { contains: search, mode: "insensitive" } },
            { brand: { name: { contains: search, mode: "insensitive" } } },
          ],
        } : {}),
      },
      orderBy: [{ brand: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      select: {
        id: true,
        name: true,
        sku: true,
        brand: { select: { name: true } },
        companyCatalogueItem: {
          select: { companyPrices: true, stockOnHand: true, stockObservedAt: true },
        },
        catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
      },
    }),
    prisma.brand.findMany({
      where: { companyId, products: { some: scope } },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ]);

  return {
    brands,
    hasMore: rows.length > PAGE_SIZE,
    items: rows.slice(0, PAGE_SIZE).map(mapCatalogueItem),
  };
}

/** Admin review: items under brands granted to a supplier, with that supplier's latest price only. */
export async function listSupplierCataloguePricesForAdmin(supplierId: string, brandId = "") {
  const { companyId } = await requireAdmin();
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, companyId },
    select: { id: true },
  });
  if (!supplier) return { brands: [] as { id: string; name: string }[], items: [] as ReturnType<typeof mapSupplierPriceRow>[] };

  const approvedAccess = await prisma.supplierCatalogueBrandAccess.findMany({
    where: {
      companyId,
      supplierId,
      status: "APPROVED",
      ...(brandId ? { brandId } : {}),
    },
    select: {
      brandId: true,
      brand: { select: { id: true, name: true } },
    },
    orderBy: [{ brand: { name: "asc" } }],
  });

  const brands = approvedAccess.map(({ brand }) => brand);
  const brandIds = brands.map((brand) => brand.id);
  if (!brandIds.length) return { brands, items: [] };

  const products = await prisma.product.findMany({
    where: {
      companyId,
      brandId: { in: brandIds },
      isActive: true,
      companyCatalogueItem: { isNot: null },
      catalogueExclusions: { none: { companyId, supplierId } },
    },
    orderBy: [{ brand: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
    take: 200,
    select: {
      id: true,
      name: true,
      sku: true,
      brand: { select: { id: true, name: true } },
      catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
      cataloguePrices: {
        where: { companyId, supplierId },
        orderBy: { revision: "desc" },
        take: 1,
        select: {
          unitPrice: true,
          moq: true,
          unitOfMeasure: true,
          revision: true,
          createdAt: true,
        },
      },
    },
  });

  return {
    brands,
    items: products.map(mapSupplierPriceRow),
  };
}

function mapSupplierPriceRow(product: {
  id: string;
  name: string;
  sku: string | null;
  brand: { id: string; name: string };
  catalogueMedia: { imageUrl: string | null; status: string; mappedSku: string } | null;
  cataloguePrices: {
    unitPrice: { toString(): string };
    moq: { toString(): string } | null;
    unitOfMeasure: string | null;
    revision: number;
    createdAt: Date;
  }[];
}) {
  const latest = product.cataloguePrices[0];
  return {
    id: product.id,
    name: product.name,
    sku: product.sku ?? "",
    brand: product.brand,
    photo: approvedPhoto(product.sku, product.catalogueMedia),
    unitPrice: latest?.unitPrice.toString() ?? null,
    moq: latest?.moq?.toString() ?? null,
    unitOfMeasure: latest?.unitOfMeasure ?? null,
    revision: latest?.revision ?? null,
    pricedAt: latest?.createdAt.toISOString() ?? null,
  };
}
