import "server-only";

import { requireAdmin, requireStaffPermission } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { remapOsfRequestSuggestionsForCosmoIds } from "@/lib/osf-imports/suggestion-remap";
import { ACTIVE_SUPPLIER_REQUEST_STATUSES } from "@/lib/suppliers/constants";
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

/** Every company brand with how many of its items this supplier sees, plus the opened brand's items. */
export async function listBrandItemAccess(supplierId: string, brandId: string) {
  const { companyId } = await requireStaffPermission("MANAGE_SUPPLIERS");
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, companyId },
    select: {
      name: true,
      supportsAllBrands: true,
      brands: { select: { brandId: true } },
      catalogueBrandAccess: { where: { status: "APPROVED" }, select: { brandId: true } },
    },
  });
  if (!supplier) return null;
  const [rows, exclusions] = await Promise.all([
    prisma.brand.findMany({
      where: { companyId, products: { some: { isActive: true } } },
      select: { id: true, name: true, _count: { select: { products: { where: { isActive: true } } } } },
      orderBy: { name: "asc" },
    }),
    prisma.supplierCatalogueSkuExclusion.findMany({
      where: { companyId, supplierId, product: { isActive: true } },
      select: { productId: true, product: { select: { brandId: true } } },
    }),
  ]);
  const granted = new Set([...supplier.brands, ...supplier.catalogueBrandAccess].map((row) => row.brandId));
  const brands = rows.map(({ id, name, _count }) => ({
    id,
    name,
    total: _count.products,
    assigned: supplier.supportsAllBrands || granted.has(id)
      ? _count.products - exclusions.filter((row) => row.product.brandId === id).length
      : 0,
  }));
  const open = brands.find((brand) => brand.id === brandId) ?? null;
  const products = open
    ? await prisma.product.findMany({
        where: { companyId, brandId, isActive: true },
        select: { id: true, name: true, sku: true, barcode: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      })
    : [];
  const excluded = new Set(exclusions.map((row) => row.productId));
  // An unassigned brand starts unticked so assigning is an explicit choice.
  const visible = !!open && (supplier.supportsAllBrands || granted.has(open.id));
  return {
    supplierName: supplier.name,
    supportsAllBrands: supplier.supportsAllBrands,
    brands,
    open,
    items: products.map((product) => ({ ...product, allowed: visible && !excluded.has(product.id) })),
  };
}

/**
 * Only items that were on screen change; unticked ones become exclusions.
 * Ticking any item assigns the brand, unticking all of them removes it.
 */
export async function setBrandItemAccess(supplierId: string, brandId: string, listed: string[], allowed: string[]) {
  const actor = await requireStaffPermission("MANAGE_SUPPLIERS");
  const { companyId } = actor;
  const scope = { companyId, supplierId };
  return prisma.$transaction(async (tx) => {
    if (!(await lockSuppliers(tx, companyId, [supplierId])).length) return null;
    const [supplier, brand, products] = await Promise.all([
      tx.supplier.findFirst({
        where: { id: supplierId, companyId },
        select: { externalId: true, brands: { where: { brandId }, select: { brandId: true } } },
      }),
      tx.brand.findFirst({ where: { id: brandId, companyId }, select: { id: true } }),
      tx.product.findMany({ where: { companyId, brandId, id: { in: listed } }, select: { id: true } }),
    ]);
    if (!supplier || !brand) return null;
    const allow = new Set(allowed);
    const ids = products.map(({ id }) => id);
    const show = ids.filter((id) => allow.has(id));
    const hide = ids.filter((id) => !allow.has(id));
    const restored = await tx.supplierCatalogueSkuExclusion.deleteMany({
      where: { ...scope, productId: { in: show } },
    });
    const excluded = await tx.supplierCatalogueSkuExclusion.createMany({
      data: hide.map((productId) => ({ ...scope, productId, createdByUserId: actor.id })),
      skipDuplicates: true,
    });

    const assigned = supplier.brands.length > 0;
    let brandChange: "ADDED" | "REMOVED" | null = null;
    let brandLocked = false;
    if (show.length && !assigned) {
      await tx.supplierBrand.createMany({ data: [{ supplierId, brandId }], skipDuplicates: true });
      brandChange = "ADDED";
    } else if (!show.length && assigned) {
      brandLocked = !!await tx.supplierRequest.findFirst({
        where: { ...scope, brandId, status: { in: [...ACTIVE_SUPPLIER_REQUEST_STATUSES] } },
        select: { id: true },
      });
      if (!brandLocked) {
        await tx.supplierBrand.deleteMany({ where: { supplierId, brandId } });
        brandChange = "REMOVED";
      }
    }
    if (brandChange && supplier.externalId) {
      await remapOsfRequestSuggestionsForCosmoIds(tx, { companyId, cosmoSupplierIds: [supplier.externalId] });
    }

    if (restored.count || excluded.count || brandChange) await writeAuditLog({
      tx, actorUserId: actor.id, entityType: "Supplier", entityId: supplierId,
      action: "CATALOGUE_BRAND_ITEMS_UPDATED",
      afterJson: { companyId, brandId, brandChange, excludedProductIds: hide },
    });
    return { shown: show.length, brandLocked };
  });
}

export async function listSuppliersForBrandAssignment() {
  const { companyId } = await requireStaffPermission("MANAGE_SUPPLIERS");
  return prisma.supplier.findMany({
    where: { companyId, status: "ACTIVE" },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}
