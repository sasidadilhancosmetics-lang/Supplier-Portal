import "server-only";

import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { approvedProductPhoto as approvedPhoto } from "@/lib/supplier/catalogue-image";
import { priceChanges } from "@/lib/supplier/price-changes";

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

/** Admin log of prices this supplier changed, from catalogue revisions and request replies. */
export async function listSupplierPriceChanges(supplierId: string) {
  const { companyId } = await requireAdmin();
  const where = { companyId, supplierId };
  const select = { id: true, productId: true, unitPrice: true, createdAt: true, product: { select: { name: true, sku: true } } };
  // shortcut: newest 1000 prices per source, paginate when a supplier outgrows it.
  const query = { orderBy: { createdAt: "desc" as const }, take: 1000, select };
  const [revisions, quotes] = await Promise.all([
    prisma.supplierCataloguePriceRevision.findMany({ where, ...query }),
    prisma.priceQuote.findMany({
      where: { ...where, kind: { in: ["SUPPLIER_ORIGINAL", "SUPPLIER_REVISED", "SUPPLIER_ACCEPTANCE"] } },
      ...query,
    }),
  ]);
  const point = (source: "Catalogue" | "Request reply") => (row: (typeof revisions)[number] | (typeof quotes)[number]) => ({
    id: row.id, productId: row.productId, source, price: row.unitPrice.toString(), at: row.createdAt,
    name: row.product.name, sku: row.product.sku,
  });
  return priceChanges([...revisions.map(point("Catalogue")), ...quotes.map(point("Request reply"))]);
}
