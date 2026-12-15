import "server-only";

import type { Prisma } from "@/generated/prisma/client";

type Db = Prisma.TransactionClient;

export type OfferLineFacts = {
  /** Company brand this line belongs to (matched product's brand, else the typed brand). */
  brand: { id: string; name: string } | null;
  brandAssigned: boolean;
  /** Company product this line is linked to, or the best barcode/name match for a new item. */
  product: { id: string; name: string; sku: string | null; barcode: string | null } | null;
  /** Product exists but the company hides it from this supplier. */
  productHidden: boolean;
  /** Line already points at a company product. */
  linked: boolean;
  /** Linked, brand assigned and item visible to the supplier: safe to accept. */
  ready: boolean;
};

type LineInput = {
  productId: string | null;
  proposedBrandId: string | null;
  proposedBrandName: string | null;
  proposedName: string | null;
  proposedBarcode: string | null;
};

const productSelect = {
  id: true,
  name: true,
  sku: true,
  barcode: true,
  brand: { select: { id: true, name: true } },
} as const;

/** How one offer line relates to our brands/items and to what this supplier may see. */
export async function offerLineFacts(
  db: Db,
  args: {
    companyId: string;
    supplier: { id: string; supportsAllBrands: boolean };
    item: LineInput;
  },
): Promise<OfferLineFacts> {
  const { companyId, supplier, item } = args;

  const typedBrandName = item.proposedBrandName?.trim();
  const typedBrand = item.proposedBrandId
    ? await db.brand.findFirst({ where: { id: item.proposedBrandId, companyId }, select: { id: true, name: true } })
    : typedBrandName
      ? await db.brand.findFirst({
          where: { companyId, name: { equals: typedBrandName, mode: "insensitive" } },
          select: { id: true, name: true },
        })
      : null;

  // Barcode is the strong match; name only as a fallback (within the typed brand when known).
  const barcode = item.proposedBarcode?.trim();
  const name = item.proposedName?.trim();
  const product = item.productId
    ? await db.product.findFirst({ where: { id: item.productId, companyId }, select: productSelect })
    : (barcode
        ? await db.product.findFirst({ where: { companyId, isActive: true, barcode }, select: productSelect })
        : null) ??
      (name
        ? await db.product.findFirst({
            where: {
              companyId,
              isActive: true,
              name: { equals: name, mode: "insensitive" },
              ...(typedBrand ? { brandId: typedBrand.id } : {}),
            },
            select: productSelect,
          })
        : null);

  const brand = product?.brand ?? typedBrand;
  let brandAssigned = false;
  if (brand) {
    brandAssigned =
      supplier.supportsAllBrands ||
      (await db.supplierBrand.count({ where: { supplierId: supplier.id, brandId: brand.id } })) > 0 ||
      (await db.supplierCatalogueBrandAccess.count({
        where: { companyId, supplierId: supplier.id, brandId: brand.id, status: "APPROVED" },
      })) > 0;
  }
  const productHidden = product
    ? (await db.supplierCatalogueSkuExclusion.count({
        where: { companyId, supplierId: supplier.id, productId: product.id },
      })) > 0
    : false;

  const linked = item.productId != null;
  return {
    brand,
    brandAssigned,
    product: product ? { id: product.id, name: product.name, sku: product.sku, barcode: product.barcode } : null,
    productHidden,
    linked,
    ready: linked && brandAssigned && !productHidden,
  };
}
