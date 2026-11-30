import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, requireAdmin, requireSupplier, lockSuppliers } = vi.hoisted(() => ({
  db: {
    $transaction: vi.fn(),
    product: { findMany: vi.fn() },
    supplier: { findFirst: vi.fn() },
    brand: { findFirst: vi.fn(), findMany: vi.fn() },
    supplierCatalogueBrandAccess: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
  },
  requireAdmin: vi.fn(),
  requireSupplier: vi.fn(),
  lockSuppliers: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/auth/guards", () => ({ requireAdmin, requireSupplier }));
vi.mock("@/lib/suppliers/locking", () => ({ lockSuppliers }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));

import {
  listCompanyCatalogue,
  listCompanyCatalogueBrands,
  listSupplierCataloguePricesForAdmin,
} from "./company-catalogue";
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

  it("lists brands with catalogue item counts for the Brands index", async () => {
    db.brand.findMany.mockResolvedValue([{
      id: brandId,
      name: "Anua",
      products: [{
        sku: "ANU03_1",
        catalogueMedia: {
          imageUrl: "https://cdn.shopify.com/s/files/1/photo.jpg",
          status: "APPROVED",
          mappedSku: "ANU03_1",
        },
      }],
      _count: { products: 3 },
    }]);
    const brands = await listCompanyCatalogueBrands();
    expect(brands).toEqual([{
      id: brandId,
      name: "Anua",
      itemCount: 3,
      photo: "https://cdn.shopify.com/s/files/1/photo.jpg",
    }]);
    expect(db.brand.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        companyId,
        products: { some: { companyId, companyCatalogueItem: { isNot: null } } },
      },
    }));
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

  it("retains each Cosmo price and Admin-only stock for the Admin company", async () => {
    const prices = { standard: "14500", ogf: "13200", discount: "12100", compareAt: "15500" };
    db.product.findMany.mockResolvedValue([{
      id: "product",
      name: "Serum",
      sku: "SKU",
      brand: { name: "Brand" },
      companyCatalogueItem: {
        companyPrices: prices,
        stockOnHand: { toString: () => "12.5" },
        stockObservedAt: new Date("2026-11-30T10:00:00.000Z"),
      },
      catalogueMedia: null,
    }]);
    const result = await listCompanyCatalogue("", 1);
    expect(result.items[0]?.prices).toEqual(prices);
    expect(result.items[0]?.stockOnHand).toBe("12.5");
    expect(result.items[0]?.stockObservedAt).toBe("2026-11-30T10:00:00.000Z");
    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId, companyCatalogueItem: { isNot: null } },
      select: expect.objectContaining({
        companyCatalogueItem: {
          select: { companyPrices: true, stockOnHand: true, stockObservedAt: true },
        },
      }),
    }));
  });

  it("lists supplier prices for Admin without company price fields", async () => {
    db.supplierCatalogueBrandAccess.findMany.mockResolvedValue([{
      brandId,
      brand: { id: brandId, name: "Brand" },
    }]);
    db.product.findMany.mockResolvedValue([{
      id: "product",
      name: "Serum",
      sku: "SKU",
      brand: { id: brandId, name: "Brand" },
      catalogueMedia: null,
      cataloguePrices: [{
        unitPrice: { toString: () => "99.50" },
        moq: null,
        unitOfMeasure: "Each",
        revision: 2,
        createdAt: new Date("2026-11-30T08:00:00.000Z"),
      }],
    }]);
    const result = await listSupplierCataloguePricesForAdmin(supplierId);
    expect(result.brands).toEqual([{ id: brandId, name: "Brand" }]);
    expect(result.items[0]).toMatchObject({
      id: "product",
      unitPrice: "99.50",
      revision: 2,
    });
    expect(JSON.stringify(result.items[0])).not.toContain("companyPrices");
    expect(JSON.stringify(result.items[0])).not.toContain("stockOnHand");
    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId,
        brandId: { in: [brandId] },
        catalogueExclusions: { none: { companyId, supplierId } },
      }),
      select: expect.objectContaining({
        cataloguePrices: expect.objectContaining({
          where: { companyId, supplierId },
        }),
      }),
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
