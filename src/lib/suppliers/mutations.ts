import "server-only";

import type { Prisma, SupplierStatus } from "@/generated/prisma/client";
import { Prisma as PrismaNS } from "@/generated/prisma/client";

import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { remapOsfRequestSuggestionsForCosmoIds } from "@/lib/osf-imports/suggestion-remap";

import { writeSupplierAuditLog } from "./audit";
import {
  blockedBrandRemovals,
  canDisableSupportsAllBrands,
} from "./brand-rules";
import { ACTIVE_SUPPLIER_REQUEST_STATUSES } from "./constants";
import { SupplierDomainError } from "./errors";
import { lockSuppliers } from "./locking";
import {
  createSupplierSchema,
  linkPortalSupplierToCosmoDirectorySchema,
  mapUnresolvedCosmoSupplierSchema,
  supplierStatusChangeSchema,
  updateSupplierCosmoCodeSchema,
  updateSupplierExternalIdSchema,
  updateSupplierSchema,
  type SupplierProfileInput,
} from "./schema";

function profileSnapshot(data: {
  name: string;
  status?: SupplierStatus;
  supportsAllBrands: boolean;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  notes: string | null;
  brandIds: string[];
}) {
  return data as Prisma.InputJsonValue;
}

async function assertUniqueSupplierName(
  companyId: string,
  name: string,
  excludeId?: string,
  client: Pick<Prisma.TransactionClient, "supplier"> = prisma,
) {
  const existing = await client.supplier.findFirst({
    where: {
      companyId,
      name: { equals: name, mode: "insensitive" },
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { id: true },
  });

  if (existing) {
    throw new SupplierDomainError(
      "DUPLICATE_NAME",
      "A supplier with this company name already exists.",
    );
  }
}

async function assertBrandsBelongToCompany(
  companyId: string,
  brandIds: string[],
  client: Pick<Prisma.TransactionClient, "brand"> = prisma,
) {
  if (brandIds.length === 0) {
    return;
  }

  const uniqueIds = [...new Set(brandIds)];
  const count = await client.brand.count({
    where: {
      companyId,
      id: { in: uniqueIds },
    },
  });

  if (count !== uniqueIds.length) {
    throw new SupplierDomainError(
      "INVALID_BRAND",
      "One or more selected brands are invalid.",
    );
  }
}

async function loadActiveRequestBrandIds(tx: Prisma.TransactionClient, companyId: string, supplierId: string) {
  const rows = await tx.supplierRequest.findMany({
    where: {
      companyId,
      supplierId,
      status: { in: [...ACTIVE_SUPPLIER_REQUEST_STATUSES] },
    },
    select: { brandId: true },
    distinct: ["brandId"],
  });
  return rows.map((row) => row.brandId);
}

function nullable(value: string | undefined): string | null {
  return value ?? null;
}

export async function createSupplier(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = createSupplierSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid supplier details.",
    );
  }

  const input = parsed.data;
  await assertUniqueSupplierName(admin.companyId, input.name);
  await assertBrandsBelongToCompany(admin.companyId, input.brandIds);

  const brandIds = [...new Set(input.brandIds)];

  const created = await prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.create({
      data: {
        companyId: admin.companyId,
        name: input.name,
        status: "PENDING_REVIEW",
        registrationSource: "ADMIN",
        supportsAllBrands: input.supportsAllBrands,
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
        brands: {
          create: brandIds.map((brandId) => ({ brandId })),
        },
      },
      include: {
        brands: { select: { brandId: true } },
      },
    });

    await writeSupplierAuditLog({
      tx,
      actorUserId: admin.id,
      entityId: supplier.id,
      action: "CREATE",
      afterJson: profileSnapshot({
        name: supplier.name,
        status: supplier.status,
        supportsAllBrands: supplier.supportsAllBrands,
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
        brandIds: supplier.brands.map((b) => b.brandId),
      }),
    });

    return supplier;
  });

  return { id: created.id };
}

async function syncBrandMemberships(
  tx: Prisma.TransactionClient,
  supplierId: string,
  currentBrandIds: string[],
  nextBrandIds: string[],
) {
  const current = new Set(currentBrandIds);
  const next = new Set(nextBrandIds);

  const toRemove = [...current].filter((id) => !next.has(id));
  const toAdd = [...next].filter((id) => !current.has(id));

  if (toRemove.length > 0) {
    await tx.supplierBrand.deleteMany({
      where: {
        supplierId,
        brandId: { in: toRemove },
      },
    });
  }

  if (toAdd.length > 0) {
    await tx.supplierBrand.createMany({
      data: toAdd.map((brandId) => ({ supplierId, brandId })),
    });
  }

  return { toRemove, toAdd };
}

export async function updateSupplierProfile(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = updateSupplierSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid supplier details.",
    );
  }

  const input = parsed.data;
  await prisma.$transaction(async (tx) => {
    await lockSuppliers(tx, admin.companyId, [input.supplierId]);
    const existing = await tx.supplier.findFirst({
      where: { id: input.supplierId, companyId: admin.companyId },
      include: { brands: { select: { brandId: true } } },
    });

    if (!existing) {
      throw new SupplierDomainError("NOT_FOUND", "Supplier not found.");
    }

    await assertUniqueSupplierName(admin.companyId, input.name, existing.id, tx);
    await assertBrandsBelongToCompany(admin.companyId, input.brandIds, tx);

    const currentBrandIds = existing.brands.map((b) => b.brandId);
    const nextBrandIds = [...new Set(input.brandIds)];
    const activeRequestBrandIds = await loadActiveRequestBrandIds(tx, admin.companyId, existing.id);

    const blocked = blockedBrandRemovals({
      currentBrandIds,
      nextBrandIds,
      activeRequestBrandIds,
    });
    if (blocked.length > 0) {
      throw new SupplierDomainError(
        "BRAND_LOCKED",
        "Cannot remove a brand that has an active supplier request.",
      );
    }

    if (
      !canDisableSupportsAllBrands({
        currentlySupportsAll: existing.supportsAllBrands,
        nextSupportsAll: input.supportsAllBrands,
        nextBrandIds,
        activeRequestBrandIds,
      })
    ) {
      throw new SupplierDomainError(
        "ALL_BRANDS_LOCKED",
        "Cannot turn off All Brands while active requests exist for brands not still selected.",
      );
    }

    const before = profileSnapshot({
      name: existing.name,
      status: existing.status,
      supportsAllBrands: existing.supportsAllBrands,
      contactName: existing.contactName,
      contactEmail: existing.contactEmail,
      contactPhone: existing.contactPhone,
      addressLine1: existing.addressLine1,
      addressLine2: existing.addressLine2,
      city: existing.city,
      region: existing.region,
      postalCode: existing.postalCode,
      country: existing.country,
      notes: existing.notes,
      brandIds: currentBrandIds,
    });

    const updated = await tx.supplier.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        supportsAllBrands: input.supportsAllBrands,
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
      },
    });

    const brandDelta = await syncBrandMemberships(
      tx,
      existing.id,
      currentBrandIds,
      nextBrandIds,
    );

    const after = profileSnapshot({
      name: updated.name,
      status: updated.status,
      supportsAllBrands: updated.supportsAllBrands,
      contactName: updated.contactName,
      contactEmail: updated.contactEmail,
      contactPhone: updated.contactPhone,
      addressLine1: updated.addressLine1,
      addressLine2: updated.addressLine2,
      city: updated.city,
      region: updated.region,
      postalCode: updated.postalCode,
      country: updated.country,
      notes: updated.notes,
      brandIds: nextBrandIds,
    });

    await writeSupplierAuditLog({
      tx,
      actorUserId: admin.id,
      entityId: existing.id,
      action: "UPDATE",
      beforeJson: before,
      afterJson: after,
    });

    if (brandDelta.toAdd.length > 0 || brandDelta.toRemove.length > 0) {
      await writeSupplierAuditLog({
        tx,
        actorUserId: admin.id,
        entityId: existing.id,
        action: "BRANDS_CHANGE",
        beforeJson: { brandIds: currentBrandIds },
        afterJson: {
          brandIds: nextBrandIds,
          added: brandDelta.toAdd,
          removed: brandDelta.toRemove,
        },
      });

      if (existing.externalId) {
        await remapOsfRequestSuggestionsForCosmoIds(tx, {
          companyId: admin.companyId,
          cosmoSupplierIds: [existing.externalId],
        });
      }
    }
  });

  return { id: input.supplierId };
}

export async function changeSupplierStatus(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = supplierStatusChangeSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError("VALIDATION", "Invalid status change.");
  }

  const existing = await prisma.supplier.findFirst({
    where: { id: parsed.data.supplierId, companyId: admin.companyId },
    select: {
      id: true,
      status: true,
      registrationSource: true,
      rejectionReason: true,
      externalId: true,
    },
  });

  if (!existing) {
    throw new SupplierDomainError("NOT_FOUND", "Supplier not found.");
  }

  // Registration rejection must use rejectSupplierRegistration (requires reason).
  if (existing.status === "REJECTED" && parsed.data.status === "INACTIVE") {
    throw new SupplierDomainError(
      "INVALID_STATUS",
      "Rejected registrations cannot be deactivated this way.",
    );
  }

  if (existing.status === parsed.data.status) {
    return { id: existing.id, status: existing.status };
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const updated = await tx.supplier.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        reviewedAt: now,
        reviewedByUserId: admin.id,
        // Activation clears a prior rejection marker; deactivation is ordinary.
        ...(parsed.data.status === "ACTIVE"
          ? { rejectionReason: null }
          : {}),
      },
      select: { id: true, status: true },
    });

    await writeSupplierAuditLog({
      tx,
      actorUserId: admin.id,
      entityId: existing.id,
      action: "STATUS_CHANGE",
      beforeJson: {
        status: existing.status,
        registrationSource: existing.registrationSource,
      },
      afterJson: {
        status: updated.status,
        event:
          parsed.data.status === "ACTIVE"
            ? "SUPPLIER_ACTIVATED"
            : "SUPPLIER_DEACTIVATED",
      },
    });

    // Rematch suggestions when ACTIVE eligibility may have changed.
    if (existing.externalId) {
      await remapOsfRequestSuggestionsForCosmoIds(tx, {
        companyId: admin.companyId,
        cosmoSupplierIds: [existing.externalId],
      });
    }
  });

  return { id: existing.id, status: parsed.data.status };
}

function normalizeExternalIdCompare(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Set or clear Cosmo OS Supplier.id on a Portal supplier (ADMIN only).
 * Rematches OsfRequestSuggestion rows for affected Cosmo ids. Never creates
 * SupplierRequests or PurchaseOrders.
 */
export async function updateSupplierExternalId(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = updateSupplierExternalIdSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid Cosmo supplier ID.",
    );
  }

  const input = parsed.data;
  const nextExternalId = input.externalId;
  const expectedExternalId = normalizeExternalIdCompare(
    input.expectedExternalId,
  );

  const existing = await prisma.supplier.findFirst({
    where: { id: input.supplierId, companyId: admin.companyId },
    select: { id: true, name: true, externalId: true, updatedAt: true },
  });
  if (!existing) {
    throw new SupplierDomainError("NOT_FOUND", "Supplier not found.");
  }

  const currentExternalId = normalizeExternalIdCompare(existing.externalId);
  if (currentExternalId !== expectedExternalId) {
    throw new SupplierDomainError(
      "EXTERNAL_ID_CONFLICT",
      "This supplier's Cosmo mapping changed. Refresh and try again.",
    );
  }

  if (currentExternalId === nextExternalId) {
    // Identity unchanged — still rematch in case suggestion rows are stale.
    const remapped =
      nextExternalId == null
        ? { updated: 0 }
        : await prisma.$transaction((tx) =>
            remapOsfRequestSuggestionsForCosmoIds(tx, {
              companyId: admin.companyId,
              cosmoSupplierIds: [nextExternalId],
            }),
          );
    return {
      id: existing.id,
      externalId: currentExternalId,
      remapped: remapped.updated,
    };
  }

  if (currentExternalId != null && !input.confirmChange) {
    throw new SupplierDomainError(
      "CONFIRMATION_REQUIRED",
      currentExternalId && nextExternalId == null
        ? "Confirm clearing the Cosmo OS Supplier ID."
        : "Confirm changing the Cosmo OS Supplier ID.",
    );
  }

  if (nextExternalId != null) {
    const clash = await prisma.supplier.findFirst({
      where: {
        companyId: admin.companyId,
        externalId: nextExternalId,
        NOT: { id: existing.id },
      },
      select: { id: true, name: true },
    });
    if (clash) {
      throw new SupplierDomainError(
        "DUPLICATE_EXTERNAL_ID",
        "That Cosmo OS Supplier ID is already mapped to another supplier in this company.",
      );
    }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.supplier.updateMany({
        where: {
          id: existing.id,
          companyId: admin.companyId,
          // Concurrent clear/set: match prior null via Prisma null filter.
          ...(currentExternalId == null
            ? { externalId: null }
            : { externalId: currentExternalId }),
        },
        data: { externalId: nextExternalId },
      });
      if (updated.count !== 1) {
        throw new SupplierDomainError(
          "EXTERNAL_ID_CONFLICT",
          "This supplier's Cosmo mapping changed. Refresh and try again.",
        );
      }

      await writeSupplierAuditLog({
        tx,
        actorUserId: admin.id,
        entityId: existing.id,
        action: "EXTERNAL_ID_CHANGE",
        beforeJson: { externalId: currentExternalId },
        afterJson: {
          externalId: nextExternalId,
          event:
            nextExternalId == null
              ? "COSMO_EXTERNAL_ID_CLEARED"
              : currentExternalId == null
                ? "COSMO_EXTERNAL_ID_SET"
                : "COSMO_EXTERNAL_ID_CHANGED",
        },
      });

      const cosmoIds = [
        ...(currentExternalId ? [currentExternalId] : []),
        ...(nextExternalId ? [nextExternalId] : []),
      ];
      const remapped = await remapOsfRequestSuggestionsForCosmoIds(tx, {
        companyId: admin.companyId,
        cosmoSupplierIds: cosmoIds,
      });

      return { remapped: remapped.updated };
    });

    return {
      id: existing.id,
      externalId: nextExternalId,
      remapped: result.remapped,
    };
  } catch (error) {
    if (
      error instanceof PrismaNS.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new SupplierDomainError(
        "DUPLICATE_EXTERNAL_ID",
        "That Cosmo OS Supplier ID is already mapped to another supplier in this company.",
      );
    }
    throw error;
  }
}

/**
 * From OSF Import Review: map an unresolved Cosmo supplier id onto an existing
 * Portal supplier in the same company (ADMIN — same as supplier edit).
 */
export async function mapUnresolvedCosmoSupplier(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = mapUnresolvedCosmoSupplierSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid mapping request.",
    );
  }

  const input = parsed.data;
  const cosmoSupplierId = input.cosmoSupplierId.trim();

  const osfImport = await prisma.osfImport.findFirst({
    where: { id: input.importId, companyId: admin.companyId },
    select: { id: true },
  });
  if (!osfImport) {
    throw new SupplierDomainError("NOT_FOUND", "Import not found.");
  }

  const unresolvedCount = await prisma.osfRequestSuggestion.count({
    where: {
      companyId: admin.companyId,
      osfImportId: osfImport.id,
      cosmoSupplierId,
      mappingStatus: "UNRESOLVED_SUPPLIER",
    },
  });
  if (unresolvedCount === 0) {
    throw new SupplierDomainError(
      "NOT_FOUND",
      "No unresolved Cosmo supplier suggestions found for that ID on this import.",
    );
  }

  return updateSupplierExternalId({
    supplierId: input.portalSupplierId,
    externalId: cosmoSupplierId,
    confirmChange: input.confirmChange,
    expectedExternalId: input.expectedPortalExternalId ?? null,
  });
}

/**
 * Link a registered Portal supplier to a Cosmo directory entry.
 * Sets both `externalId` (Cosmo id) and `cosmoSupplierCode` so they are one person.
 */
export async function linkPortalSupplierToCosmoDirectory(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = linkPortalSupplierToCosmoDirectorySchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid Cosmo supplier link.",
    );
  }

  const {
    supplierId,
    cosmoSupplierId,
    expectedExternalId,
    expectedCosmoSupplierCode,
    confirmChange,
  } = parsed.data;
  const expectedId = expectedExternalId?.trim() || null;
  const expectedCode = expectedCosmoSupplierCode?.trim().toUpperCase() || null;

  const existing = await prisma.supplier.findFirst({
    where: { id: supplierId, companyId: admin.companyId },
    select: { id: true, externalId: true, cosmoSupplierCode: true },
  });
  if (!existing) throw new SupplierDomainError("NOT_FOUND", "Supplier not found.");

  const currentId = existing.externalId?.trim() || null;
  const currentCode = existing.cosmoSupplierCode?.trim().toUpperCase() || null;
  if (currentId !== expectedId || currentCode !== expectedCode) {
    throw new SupplierDomainError(
      "EXTERNAL_ID_CONFLICT",
      "This supplier's Cosmo mapping changed. Refresh and try again.",
    );
  }

  let nextId: string | null = null;
  let nextCode: string | null = null;
  let nextName: string | null = null;

  if (cosmoSupplierId) {
    const entry = await prisma.cosmoSupplierDirectoryEntry.findFirst({
      where: {
        companyId: admin.companyId,
        cosmoSupplierId,
      },
      select: { cosmoSupplierId: true, code: true, name: true },
    });
    if (!entry) {
      throw new SupplierDomainError(
        "VALIDATION",
        "That Cosmo supplier is not in the synced directory. Push suppliers from Cosmo first.",
      );
    }
    nextId = entry.cosmoSupplierId;
    nextCode = entry.code;
    nextName = entry.name;
  }

  if (currentId === nextId && currentCode === nextCode) {
    return {
      id: existing.id,
      externalId: currentId,
      cosmoSupplierCode: currentCode,
      cosmoSupplierName: nextName,
    };
  }

  if ((currentId != null || currentCode != null) && !confirmChange) {
    throw new SupplierDomainError(
      "CONFIRMATION_REQUIRED",
      nextId == null
        ? "Confirm clearing the Cosmo supplier link."
        : "Confirm changing the Cosmo supplier link.",
    );
  }

  if (nextId != null) {
    const clash = await prisma.supplier.findFirst({
      where: {
        companyId: admin.companyId,
        OR: [
          { externalId: nextId },
          { cosmoSupplierCode: nextCode! },
        ],
        NOT: { id: existing.id },
      },
      select: { id: true },
    });
    if (clash) {
      throw new SupplierDomainError(
        "DUPLICATE_EXTERNAL_ID",
        "That Cosmo supplier is already linked to another Portal supplier.",
      );
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.supplier.updateMany({
        where: {
          id: existing.id,
          companyId: admin.companyId,
          ...(currentId == null ? { externalId: null } : { externalId: currentId }),
          ...(currentCode == null
            ? { cosmoSupplierCode: null }
            : { cosmoSupplierCode: currentCode }),
        },
        data: {
          externalId: nextId,
          cosmoSupplierCode: nextCode,
        },
      });
      if (updated.count !== 1) {
        throw new SupplierDomainError(
          "EXTERNAL_ID_CONFLICT",
          "This supplier's Cosmo mapping changed. Refresh and try again.",
        );
      }

      await writeSupplierAuditLog({
        tx,
        actorUserId: admin.id,
        entityId: existing.id,
        action: "EXTERNAL_ID_CHANGE",
        beforeJson: {
          externalId: currentId,
          cosmoSupplierCode: currentCode,
        },
        afterJson: {
          externalId: nextId,
          cosmoSupplierCode: nextCode,
          cosmoSupplierName: nextName,
          event:
            nextId == null
              ? "COSMO_SUPPLIER_LINK_CLEARED"
              : currentId == null
                ? "COSMO_SUPPLIER_LINK_SET"
                : "COSMO_SUPPLIER_LINK_CHANGED",
        },
      });

      const cosmoIds = [
        ...(currentId ? [currentId] : []),
        ...(nextId ? [nextId] : []),
      ];
      if (cosmoIds.length > 0) {
        await remapOsfRequestSuggestionsForCosmoIds(tx, {
          companyId: admin.companyId,
          cosmoSupplierIds: cosmoIds,
        });
      }
    });
  } catch (error) {
    if (
      error instanceof PrismaNS.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new SupplierDomainError(
        "DUPLICATE_EXTERNAL_ID",
        "That Cosmo supplier is already linked to another Portal supplier.",
      );
    }
    throw error;
  }

  return {
    id: existing.id,
    externalId: nextId,
    cosmoSupplierCode: nextCode,
    cosmoSupplierName: nextName,
  };
}

/** Set or clear Cosmo supplier code (e.g. OUT0119) for Portal↔Cosmo mapping. */
export async function updateSupplierCosmoCode(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = updateSupplierCosmoCodeSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SupplierDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid Cosmo supplier code.",
    );
  }
  const { supplierId, cosmoSupplierCode, expectedCosmoSupplierCode } = parsed.data;
  const expected = expectedCosmoSupplierCode?.trim().toUpperCase() || null;
  const next = cosmoSupplierCode;

  const existing = await prisma.supplier.findFirst({
    where: { id: supplierId, companyId: admin.companyId },
    select: { id: true, cosmoSupplierCode: true },
  });
  if (!existing) throw new SupplierDomainError("NOT_FOUND", "Supplier not found.");
  const current = existing.cosmoSupplierCode?.trim().toUpperCase() || null;
  if (current !== expected) {
    throw new SupplierDomainError(
      "EXTERNAL_ID_CONFLICT",
      "This supplier's Cosmo code changed. Refresh and try again.",
    );
  }
  if (current === next) return { id: existing.id, cosmoSupplierCode: current };

  if (next != null) {
    const clash = await prisma.supplier.findFirst({
      where: { companyId: admin.companyId, cosmoSupplierCode: next, NOT: { id: existing.id } },
      select: { id: true },
    });
    if (clash) {
      throw new SupplierDomainError(
        "DUPLICATE_EXTERNAL_ID",
        "That Cosmo supplier code is already mapped to another supplier.",
      );
    }
  }

  await prisma.supplier.update({
    where: { id: existing.id },
    data: { cosmoSupplierCode: next },
  });
  await writeSupplierAuditLog({
    actorUserId: admin.id,
    entityId: existing.id,
    action: "UPDATE",
    beforeJson: { cosmoSupplierCode: current },
    afterJson: { cosmoSupplierCode: next },
  });
  return { id: existing.id, cosmoSupplierCode: next };
}

export type { SupplierProfileInput };
