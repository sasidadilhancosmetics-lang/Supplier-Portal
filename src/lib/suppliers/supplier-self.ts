import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import { requireSupplierIdentity } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";

import { writeSupplierAuditLog } from "./audit";
import { SupplierDomainError } from "./errors";
import { lockSuppliers } from "./locking";
import { supplierSelfProfileSchema } from "./schema";

/** Invited suppliers fill in their details before activation; inactive and rejected stay locked out. */
const canEditProfile = (status: string) => status === "ACTIVE" || status === "PENDING_REVIEW";

/**
 * Supplier self-service profile update.
 * Derives supplierId from the authenticated user. Cannot change status or companyId; brands are admin-only.
 */
export async function updateOwnSupplierProfile(raw: unknown) {
  const user = await requireSupplierIdentity();
  const supplierId = user.supplierId!;

  const parsed = supplierSelfProfileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid supplier details.",
    );
  }
  const input = parsed.data;

  await prisma.$transaction(async (tx) => {
    await lockSuppliers(tx, user.companyId, [supplierId]);
    const existing = await tx.supplier.findFirst({
      where: { id: supplierId, companyId: user.companyId },
    });
    if (!existing || !canEditProfile(existing.status)) {
      throw new SupplierDomainError("NOT_FOUND", "Supplier not found.");
    }

    const nullable = (value: string | undefined) => value ?? null;

    const before = { name: existing.name } as Prisma.InputJsonValue;

    await tx.supplier.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        contactName: nullable(input.contactName),
        contactEmail: nullable(input.contactEmail),
        contactPhone: nullable(input.contactPhone),
        addressLine1: nullable(input.addressLine1),
        addressLine2: nullable(input.addressLine2),
        city: nullable(input.city),
        region: nullable(input.region),
        postalCode: nullable(input.postalCode),
        country: nullable(input.country),
        notes: nullable(input.notes),
        // status intentionally unchanged
      },
    });

    await writeSupplierAuditLog({
      tx,
      actorUserId: user.id,
      entityId: supplierId,
      action: "UPDATE",
      beforeJson: before,
      afterJson: {
        name: input.name,
        event: "SUPPLIER_SELF_PROFILE_UPDATE",
      },
    });
  });

  return { id: supplierId };
}

export async function getOwnSupplierProfile() {
  const user = await requireSupplierIdentity();
  const supplier = await prisma.supplier.findFirst({
    where: { id: user.supplierId!, companyId: user.companyId },
  });
  if (!supplier || !canEditProfile(supplier.status)) {
    throw new SupplierDomainError("NOT_FOUND", "Supplier not found.");
  }

  return {
    supplier: {
      id: supplier.id,
      name: supplier.name,
      status: supplier.status,
      contactName: supplier.contactName,
      contactEmail: supplier.contactEmail,
      contactPhone: supplier.contactPhone,
      addressLine1: supplier.addressLine1,
      addressLine2: supplier.addressLine2,
      city: supplier.city,
      region: supplier.region,
      postalCode: supplier.postalCode,
      country: supplier.country,
      notes: supplier.notes,
    },
  };
}
