import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, requireAdmin, requireSupplier, lockSuppliers } = vi.hoisted(() => ({
  db: {
    $transaction: vi.fn(),
    product: { findMany: vi.fn() },
    supplier: { findFirst: vi.fn() },
    brand: { findFirst: vi.fn(), findMany: vi.fn() },
    supplierCatalogueBrandAccess: { createMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
  },
  requireAdmin: vi.fn(),
  requireSupplier: vi.fn(),
  lockSuppliers: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/auth/guards", () => ({ requireAdmin, requireSupplier }));
vi.mock("@/lib/suppliers/locking", () => ({ lockSuppliers }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));

import { listCompanyCatalogue } from "./company-catalogue";
import { requestCatalogueBrand, reviewCatalogueBrand } from "./catalogue-brands";

const companyId = "company";
const supplierId = "supplier";
const brandId = "brand";

beforeEach(() => {
  vi.resetAllMocks();
  requireAdmin.mockResolvedValue({ id: "admin", companyId });
  requireSupplier.mockResolvedValue({ id: "supplier-user", companyId, supplierId });
  lockSuppliers.mockResolvedValue([{ id: supplierId }]);
  db.$transaction.mockImplementation((callback) => callback(db));
  db.supplier.findFirst.mockResolvedValue({ id: supplierId });
  db.brand.findFirst.mockResolvedValue({ id: brandId });
  db.brand.findMany.mockResolvedValue([{ id: brandId, name: "Brand" }]);
});

describe("standing company catalogue", () => {
  it("requires Admin before reading private prices", async () => {
    requireAdmin.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(listCompanyCatalogue("", 1)).rejects.toThrow("FORBIDDEN");
    expect(db.product.findMany).not.toHaveBeenCalled();
    expect(db.brand.findMany).not.toHaveBeenCalled();
  });

  it("keeps company brand choices available when filtering the catalogue", async () => {
    db.product.findMany.mockResolvedValue([]);
    const result = await listCompanyCatalogue("missing", 2, brandId);
    expect(result.brands).toEqual([{ id: brandId, name: "Brand" }]);
    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ companyId, brandId, companyCatalogueItem: { isNot: null } }),
      skip: 25,
    }));
    expect(db.brand.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId, products: { some: { companyId, companyCatalogueItem: { isNot: null } } } },
    }));
  });

  it("retains each Cosmo price and scopes the read to the Admin company", async () => {
    const prices = { standard: "14500", ogf: "13200", discount: "12100", compareAt: "15500" };
    db.product.findMany.mockResolvedValue([{
      id: "product", sku: "SKU", companyCatalogueItem: { companyPrices: prices }, catalogueMedia: null,
    }]);
    const result = await listCompanyCatalogue("", 1);
    expect(result.items[0]?.prices).toEqual(prices);
    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId, companyCatalogueItem: { isNot: null } },
    }));
  });

  it("creates a pending request scoped to the signed-in supplier", async () => {
    db.supplierCatalogueBrandAccess.createMany.mockResolvedValue({ count: 1 });
    expect(await requestCatalogueBrand(brandId)).toBe(true);
    expect(db.supplierCatalogueBrandAccess.createMany).toHaveBeenCalledWith({
      data: [{ companyId, supplierId, brandId, status: "PENDING" }],
      skipDuplicates: true,
    });
  });

  it("requires Admin approval and scopes the grant to the Admin company", async () => {
    requireAdmin.mockRejectedValueOnce(new Error("FORBIDDEN"));
    const request = { supplierId, brandId, decision: "APPROVED" };
    await expect(reviewCatalogueBrand(request)).rejects.toThrow("FORBIDDEN");
    expect(db.supplierCatalogueBrandAccess.upsert).not.toHaveBeenCalled();
    db.supplierCatalogueBrandAccess.findUnique.mockResolvedValue({ status: "PENDING" });
    expect(await reviewCatalogueBrand(request)).toBe(true);
    expect(db.supplierCatalogueBrandAccess.upsert).toHaveBeenCalledWith({
      where: { companyId_supplierId_brandId: { companyId, supplierId, brandId } },
      create: { companyId, supplierId, brandId, status: "APPROVED" },
      update: { status: "APPROVED" },
    });
  });

  it("rejects another company's brand without changing access", async () => {
    db.brand.findFirst.mockResolvedValue(null);
    expect(await reviewCatalogueBrand({ supplierId, brandId, decision: "APPROVED" })).toBe(false);
    expect(db.supplierCatalogueBrandAccess.upsert).not.toHaveBeenCalled();
  });
});
