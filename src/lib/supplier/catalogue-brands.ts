import "server-only";

import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { lockSuppliers } from "@/lib/suppliers/locking";

const id = z.string().min(1).max(128);

function listBrands(companyId: string, supplierId: string) {
  // Any brand with active products (OSF / Cosmo) or an existing grant can be assigned.
  // CompanyCatalogueItem is not required — standing Cosmo import may still be empty.
  return prisma.brand.findMany({
    where: {
      companyId,
      OR: [
        { products: { some: { companyId, isActive: true } } },
        { catalogueAccess: { some: { companyId, supplierId } } },
      ],
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true,
      catalogueAccess: { where: { companyId, supplierId }, select: { status: true } },
    },
  });
}

export async function listCatalogueBrandsForAdmin(supplierId: string) {
  const admin = await requireAdmin();
  const supplier = await prisma.supplier.findFirst({
    where: { companyId: admin.companyId, id: supplierId }, select: { id: true },
  });
  return supplier ? listBrands(admin.companyId, supplier.id) : [];
}

const reviewSchema = z.object({
  supplierId: id,
  brandId: id,
  decision: z.enum(["APPROVED", "REJECTED"]),
});

export async function reviewCatalogueBrand(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = reviewSchema.safeParse(raw);
  if (!parsed.success) return false;
  const { companyId } = admin;
  const { supplierId, brandId, decision } = parsed.data;
  const key = { companyId, supplierId, brandId };
  return prisma.$transaction(async (tx) => {
    if (!(await lockSuppliers(tx, companyId, [supplierId])).length) return false;
    if (!await tx.brand.findFirst({ where: { id: brandId, companyId }, select: { id: true } })) return false;
    const existing = await tx.supplierCatalogueBrandAccess.findUnique({ where: { companyId_supplierId_brandId: key } });
    if (decision === "REJECTED" && !existing) return false;
    if (existing?.status === decision) return true;
    await tx.supplierCatalogueBrandAccess.upsert({
      where: { companyId_supplierId_brandId: key },
      create: { ...key, status: decision },
      update: { status: decision },
    });
    await writeAuditLog({
      tx, actorUserId: admin.id, entityType: "Supplier", entityId: supplierId,
      action: "CATALOGUE_BRAND_REVIEWED",
      afterJson: { companyId, brandId, status: decision, previousStatus: existing?.status ?? null },
    });
    return true;
  });
}
