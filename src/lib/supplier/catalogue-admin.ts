import "server-only";

import { requireAdmin } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { lockSuppliers } from "@/lib/suppliers/locking";

export async function searchCatalogueExclusions(supplierId: string, search: string) {
  const admin = await requireAdmin();
  const scope = { companyId: admin.companyId, supplierId };
  const supplier = await prisma.supplier.findFirst({ where: { id: supplierId, companyId: admin.companyId }, select: { id: true } });
  if (!supplier) return [];
  const products = await prisma.product.findMany({
    where: {
      companyId: admin.companyId,
      ...(search ? {
        OR: [{ sku: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }],
      } : {
        OR: [
          { catalogueExclusions: { some: scope } },
          { catalogueMedia: { is: { status: "NEEDS_REVIEW" } } },
        ],
      }),
    },
    select: {
      id: true, name: true, sku: true,
      catalogueExclusions: { where: scope, select: { productId: true } },
      catalogueMedia: { select: { status: true, refreshFailedAt: true } },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }], take: 26,
  });
  return products.map(({ catalogueExclusions, catalogueMedia, ...product }) => ({
    ...product, hidden: catalogueExclusions.length > 0,
    photoStatus: catalogueMedia?.status ?? null, photoStale: !!catalogueMedia?.refreshFailedAt,
  }));
}

export async function setCatalogueExclusion(supplierId: string, productId: string, hide: boolean) {
  const admin = await requireAdmin();
  const scope = { companyId: admin.companyId, supplierId, productId };
  return prisma.$transaction(async (tx) => {
    const locked = await lockSuppliers(tx, admin.companyId, [supplierId]);
    if (!locked.length || !await tx.product.findFirst({ where: { id: productId, companyId: admin.companyId }, select: { id: true } })) {
      return false;
    }
    const changed = hide
      ? await tx.supplierCatalogueSkuExclusion.createMany({ data: { ...scope, createdByUserId: admin.id }, skipDuplicates: true })
      : await tx.supplierCatalogueSkuExclusion.deleteMany({ where: scope });
    if (changed.count) await writeAuditLog({
      tx, actorUserId: admin.id, entityType: "Supplier", entityId: supplierId,
      action: hide ? "CATALOGUE_SKU_EXCLUDED" : "CATALOGUE_SKU_RESTORED",
      afterJson: { companyId: admin.companyId, productId },
    });
    return true;
  });
}

/** Brands the supplier can see, plus the items of the opened one with their tick state. */
export async function listBrandItemAccess(supplierId: string, brandId: string) {
  const { companyId } = await requireAdmin();
  const empty = { brands: [] as { id: string; name: string }[], items: [] as { id: string; name: string; sku: string | null; allowed: boolean }[] };
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, companyId },
    select: {
      supportsAllBrands: true,
      brands: { select: { brandId: true } },
      catalogueBrandAccess: { where: { status: "APPROVED" }, select: { brandId: true } },
    },
  });
  if (!supplier) return empty;
  const brands = await prisma.brand.findMany({
    where: {
      companyId,
      products: { some: { isActive: true } },
      ...(supplier.supportsAllBrands ? {} : {
        id: { in: [...supplier.brands, ...supplier.catalogueBrandAccess].map((row) => row.brandId) },
      }),
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  if (!brands.some((brand) => brand.id === brandId)) return { ...empty, brands };
  const products = await prisma.product.findMany({
    where: { companyId, brandId, isActive: true },
    select: { id: true, name: true, sku: true, catalogueExclusions: { where: { companyId, supplierId }, select: { productId: true } } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return {
    brands,
    items: products.map(({ catalogueExclusions, ...product }) => ({ ...product, allowed: !catalogueExclusions.length })),
  };
}

/** Only items that were on screen change; unticked ones become exclusions. */
export async function setBrandItemAccess(supplierId: string, brandId: string, listed: string[], allowed: string[]) {
  const admin = await requireAdmin();
  const scope = { companyId: admin.companyId, supplierId };
  return prisma.$transaction(async (tx) => {
    if (!(await lockSuppliers(tx, admin.companyId, [supplierId])).length) return false;
    const products = await tx.product.findMany({
      where: { companyId: admin.companyId, brandId, id: { in: listed } },
      select: { id: true },
    });
    const allow = new Set(allowed);
    const ids = products.map(({ id }) => id);
    const hide = ids.filter((id) => !allow.has(id));
    const restored = await tx.supplierCatalogueSkuExclusion.deleteMany({
      where: { ...scope, productId: { in: ids.filter((id) => allow.has(id)) } },
    });
    const excluded = await tx.supplierCatalogueSkuExclusion.createMany({
      data: hide.map((productId) => ({ ...scope, productId, createdByUserId: admin.id })),
      skipDuplicates: true,
    });
    if (restored.count || excluded.count) await writeAuditLog({
      tx, actorUserId: admin.id, entityType: "Supplier", entityId: supplierId,
      action: "CATALOGUE_BRAND_ITEMS_UPDATED",
      afterJson: { companyId: admin.companyId, brandId, excludedProductIds: hide },
    });
    return true;
  });
}
