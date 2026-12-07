import type { Prisma } from "@/generated/prisma/client";

import { createId } from "@/lib/id";

import type { CosmoOsfItem } from "./schema";

const UPDATE_CHUNK = 40;

function chunk<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/** Create or refresh OSF-owned references before mapping lines. The caller holds the company lock. */
export async function provisionOsfProducts(
  tx: Prisma.TransactionClient,
  companyId: string,
  items: CosmoOsfItem[],
): Promise<Set<string>> {
  const vendorsByBrand = new Map<string, Set<string>>();
  for (const item of items) {
    const vendors = vendorsByBrand.get(item.brand.name) ?? new Set<string>();
    vendors.add(item.brand.cosmoVendorId);
    vendorsByBrand.set(item.brand.name, vendors);
  }
  // The current Brand model has no Cosmo vendor ID. Do not assign a brand name
  // to two different source vendors in the same transfer without review.
  const ambiguousBrands = new Set(
    [...vendorsByBrand].filter(([, vendors]) => vendors.size > 1).map(([name]) => name),
  );
  const names = [...vendorsByBrand.keys()].filter((name) => !ambiguousBrands.has(name));
  const brands = await tx.brand.findMany({
    where: { companyId, name: { in: names } },
    select: { id: true, name: true },
  });
  const brandIds = new Map(brands.map((brand) => [brand.name, brand.id]));
  const brandsToCreate = names
    .filter((name) => !brandIds.has(name))
    .map((name) => ({ id: createId(), companyId, name }));
  if (brandsToCreate.length > 0) {
    // One round-trip instead of N brand.create calls (large OSF pushes).
    await tx.brand.createMany({ data: brandsToCreate });
    for (const brand of brandsToCreate) brandIds.set(brand.name, brand.id);
  }

  // Include zero-qty SKUs so the Portal board can show the full Cosmo OSF set.
  const skus = [...new Set(items.map((item) => item.sku))];
  const products = await tx.product.findMany({
    where: { companyId, sku: { in: skus } },
    select: { id: true, brandId: true, sku: true, name: true, barcode: true, isActive: true },
  });
  const byBrandSku = new Map<string, typeof products>();
  const key = (brandId: string, sku: string) => JSON.stringify([brandId, sku]);
  for (const product of products) {
    if (!product.sku) continue;
    const productKey = key(product.brandId, product.sku);
    byBrandSku.set(productKey, [...(byBrandSku.get(productKey) ?? []), product]);
  }
  const processed = new Set<string>();
  const productsToCreate: Array<{
    id: string;
    companyId: string;
    brandId: string;
    sku: string;
    name: string;
    barcode: string | null;
    isActive: boolean;
  }> = [];
  const updates: Array<{ id: string; name: string; barcode?: string }> = [];

  for (const item of items) {
    if (ambiguousBrands.has(item.brand.name)) continue;
    const brandId = brandIds.get(item.brand.name);
    if (!brandId) continue;
    const productKey = key(brandId, item.sku);
    if (processed.has(productKey)) continue;
    processed.add(productKey);
    const candidates = byBrandSku.get(productKey) ?? [];
    const name = item.description.trim() || item.sku;
    if (candidates.length === 1 && candidates[0]!.isActive) {
      const current = candidates[0]!;
      if (current.name !== name || (item.barcode && current.barcode !== item.barcode)) {
        updates.push({ id: current.id, name, barcode: item.barcode });
      }
      continue;
    }
    // Inactive or duplicate legacy references need review; do not reactivate or
    // silently choose one. Never create a second reference for the same pair.
    if (candidates.length > 0) continue;
    const product = {
      id: createId(),
      companyId,
      brandId,
      sku: item.sku,
      name,
      barcode: item.barcode ?? null,
      isActive: true,
    };
    productsToCreate.push(product);
    byBrandSku.set(productKey, [product]);
  }

  if (productsToCreate.length > 0) {
    await tx.product.createMany({ data: productsToCreate });
  }

  for (const group of chunk(updates, UPDATE_CHUNK)) {
    await Promise.all(
      group.map((row) =>
        tx.product.update({ where: { id: row.id }, data: { name: row.name, barcode: row.barcode } }),
      ),
    );
  }

  return ambiguousBrands;
}
