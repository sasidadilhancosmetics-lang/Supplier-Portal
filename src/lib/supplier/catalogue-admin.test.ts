import { beforeEach, expect, it, vi } from "vitest";

const { db, requireAdmin, requireStaffPermission, audit, lockSuppliers } = vi.hoisted(() => ({
  db: {
    $transaction: vi.fn(),
    product: { findFirst: vi.fn(), findMany: vi.fn() },
    supplier: { findFirst: vi.fn() },
    brand: { findFirst: vi.fn() },
    supplierBrand: { createMany: vi.fn(), deleteMany: vi.fn() },
    supplierRequest: { findFirst: vi.fn() },
    supplierCatalogueSkuExclusion: { createMany: vi.fn(), deleteMany: vi.fn() },
  },
  requireAdmin: vi.fn(),
  requireStaffPermission: vi.fn(),
  audit: vi.fn(),
  lockSuppliers: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/auth/guards", () => ({ requireAdmin, requireStaffPermission }));
vi.mock("@/lib/osf-imports/suggestion-remap", () => ({ remapOsfRequestSuggestionsForCosmoIds: vi.fn() }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: audit }));
vi.mock("@/lib/suppliers/locking", () => ({ lockSuppliers }));

import { setBrandItemAccess, setCatalogueExclusion } from "./catalogue-admin";

beforeEach(() => {
  vi.resetAllMocks();
  requireAdmin.mockResolvedValue({ id: "admin", companyId: "company" });
  requireStaffPermission.mockResolvedValue({ id: "admin", companyId: "company" });
  lockSuppliers.mockResolvedValue([{ id: "supplier" }]);
  db.$transaction.mockImplementation((operation) => operation(db));
  db.product.findFirst.mockResolvedValue({ id: "product" });
});

it("does not mutate an exclusion for a supplier or product outside the company", async () => {
  lockSuppliers.mockResolvedValueOnce([]);
  expect(await setCatalogueExclusion("foreign", "product", true)).toBe(false);
  db.product.findFirst.mockResolvedValueOnce(null);
  expect(await setCatalogueExclusion("supplier", "foreign", true)).toBe(false);
  expect(db.supplierCatalogueSkuExclusion.createMany).not.toHaveBeenCalled();
  expect(audit).not.toHaveBeenCalled();
});

it("hides and restores a product by tenant-scoped exclusion only", async () => {
  db.supplierCatalogueSkuExclusion.createMany.mockResolvedValue({ count: 1 });
  db.supplierCatalogueSkuExclusion.deleteMany.mockResolvedValue({ count: 1 });
  const scope = { companyId: "company", supplierId: "supplier", productId: "product" };
  expect(await setCatalogueExclusion("supplier", "product", true)).toBe(true);
  expect(await setCatalogueExclusion("supplier", "product", false)).toBe(true);
  expect(db.supplierCatalogueSkuExclusion.createMany).toHaveBeenCalledWith({ data: { ...scope, createdByUserId: "admin" }, skipDuplicates: true });
  expect(db.supplierCatalogueSkuExclusion.deleteMany).toHaveBeenCalledWith({ where: scope });
  expect(audit).toHaveBeenCalledTimes(2);
});

const listed = ["kept", "unticked"];
function brandFixture(assigned: boolean) {
  db.supplier.findFirst.mockResolvedValue({ externalId: null, brands: assigned ? [{ brandId: "brand" }] : [] });
  db.brand.findFirst.mockResolvedValue({ id: "brand" });
  db.product.findMany.mockResolvedValue([{ id: "kept" }, { id: "unticked" }]);
  db.supplierCatalogueSkuExclusion.createMany.mockResolvedValue({ count: 1 });
  db.supplierCatalogueSkuExclusion.deleteMany.mockResolvedValue({ count: 0 });
}

it("assigns the brand and stores unticked items as exclusions", async () => {
  brandFixture(false);
  expect(await setBrandItemAccess("supplier", "brand", listed, ["kept"])).toEqual({ shown: 1, brandLocked: false });
  expect(requireStaffPermission).toHaveBeenCalledWith("MANAGE_SUPPLIERS");
  expect(db.supplierCatalogueSkuExclusion.createMany).toHaveBeenCalledWith({
    data: [{ companyId: "company", supplierId: "supplier", productId: "unticked", createdByUserId: "admin" }],
    skipDuplicates: true,
  });
  expect(db.supplierBrand.createMany).toHaveBeenCalledWith({ data: [{ supplierId: "supplier", brandId: "brand" }], skipDuplicates: true });
});

it("removes the brand when nothing is ticked, unless it has an active request", async () => {
  brandFixture(true);
  db.supplierRequest.findFirst.mockResolvedValueOnce({ id: "request" });
  expect(await setBrandItemAccess("supplier", "brand", listed, [])).toEqual({ shown: 0, brandLocked: true });
  expect(db.supplierBrand.deleteMany).not.toHaveBeenCalled();
  expect(await setBrandItemAccess("supplier", "brand", listed, [])).toEqual({ shown: 0, brandLocked: false });
  expect(db.supplierBrand.deleteMany).toHaveBeenCalledWith({ where: { supplierId: "supplier", brandId: "brand" } });
});

it("writes nothing without permission or for a supplier or brand outside the company", async () => {
  brandFixture(false);
  requireStaffPermission.mockRejectedValueOnce(new Error("FORBIDDEN"));
  await expect(setBrandItemAccess("supplier", "brand", listed, listed)).rejects.toThrow("FORBIDDEN");
  lockSuppliers.mockResolvedValueOnce([]);
  expect(await setBrandItemAccess("foreign", "brand", listed, listed)).toBeNull();
  db.brand.findFirst.mockResolvedValueOnce(null);
  expect(await setBrandItemAccess("supplier", "foreign", listed, listed)).toBeNull();
  expect(db.supplierCatalogueSkuExclusion.createMany).not.toHaveBeenCalled();
  expect(db.supplierBrand.createMany).not.toHaveBeenCalled();
});
