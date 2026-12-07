import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/id", () => ({ createId: vi.fn(() => "generated") }));

import { provisionOsfProducts } from "./provision-products";
import type { CosmoOsfItem } from "./schema";

function item(sku: string, brand = "Brand A", vendor = "vendor-a", qty = 2): CosmoOsfItem {
  return {
    lineKey: sku,
    sku,
    description: `Title ${sku}`,
    barcode: undefined,
    brand: { name: brand, cosmoVendorId: vendor },
    quantity: { totalOrderQty: qty },
  };
}

function client() {
  return {
    brand: { findMany: vi.fn(), createMany: vi.fn() },
    product: { findMany: vi.fn(), createMany: vi.fn(), update: vi.fn() },
  };
}

describe("OSF-owned product references", () => {
  const tx = client();
  beforeEach(() => {
    vi.resetAllMocks();
    tx.brand.findMany.mockResolvedValue([]);
    tx.brand.createMany.mockResolvedValue({ count: 0 });
    tx.product.findMany.mockResolvedValue([]);
    tx.product.createMany.mockResolvedValue({ count: 0 });
  });

  it("creates one brand and product for a new exact SKU and reuses it across OSF lines", async () => {
    const ambiguous = await provisionOsfProducts(tx as never, "company-a", [item("SKU-1"), item("SKU-1")]);
    expect(ambiguous.size).toBe(0);
    expect(tx.brand.createMany).toHaveBeenCalledTimes(1);
    expect(tx.brand.createMany).toHaveBeenCalledWith({
      data: [{ id: "generated", companyId: "company-a", name: "Brand A" }],
    });
    expect(tx.product.createMany).toHaveBeenCalledTimes(1);
    expect(tx.product.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          companyId: "company-a",
          sku: "SKU-1",
          name: "Title SKU-1",
          isActive: true,
        }),
      ],
    });
  });

  it("updates the OSF title on a unique active reference without replacing its identity", async () => {
    tx.brand.findMany.mockResolvedValue([{ id: "brand-a", name: "Brand A" }]);
    tx.product.findMany.mockResolvedValue([{ id: "product-a", brandId: "brand-a", sku: "SKU-1", name: "Old", isActive: true }]);
    await provisionOsfProducts(tx as never, "company-a", [item("SKU-1")]);
    expect(tx.product.update).toHaveBeenCalledWith({ where: { id: "product-a" }, data: { name: "Title SKU-1" } });
    expect(tx.product.createMany).not.toHaveBeenCalled();
  });

  it("leaves inactive and duplicate legacy references for review", async () => {
    tx.brand.findMany.mockResolvedValue([{ id: "brand-a", name: "Brand A" }]);
    tx.product.findMany.mockResolvedValue([
      { id: "inactive", brandId: "brand-a", sku: "SKU-1", name: "Old", isActive: false },
    ]);
    await provisionOsfProducts(tx as never, "company-a", [item("SKU-1")]);
    expect(tx.product.createMany).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();

    tx.product.findMany.mockResolvedValue([
      { id: "first", brandId: "brand-a", sku: "SKU-1", name: "First", isActive: true },
      { id: "second", brandId: "brand-a", sku: "SKU-1", name: "Second", isActive: true },
    ]);
    await provisionOsfProducts(tx as never, "company-a", [item("SKU-1")]);
    expect(tx.product.createMany).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it("stores a pushed barcode and never clears one the push omits", async () => {
    tx.brand.findMany.mockResolvedValue([{ id: "brand-a", name: "Brand A" }]);
    tx.product.findMany.mockResolvedValue([
      { id: "p1", brandId: "brand-a", sku: "SKU-1", name: "Title SKU-1", barcode: "111", isActive: true },
    ]);
    await provisionOsfProducts(tx as never, "company-a", [item("SKU-1")]);
    expect(tx.product.update).not.toHaveBeenCalled();

    await provisionOsfProducts(tx as never, "company-a", [{ ...item("SKU-1"), barcode: "222" }]);
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { name: "Title SKU-1", barcode: "222" },
    });
  });

  it("does not merge two source vendors under one brand name", async () => {
    const ambiguous = await provisionOsfProducts(tx as never, "company-a", [
      item("SKU-1", "Brand A", "vendor-a"),
      item("SKU-2", "Brand A", "vendor-b"),
      item("ZERO", "Brand B", "vendor-c", 0),
    ]);
    expect([...ambiguous]).toEqual(["Brand A"]);
    expect(tx.brand.createMany).toHaveBeenCalledWith({
      data: [{ id: "generated", companyId: "company-a", name: "Brand B" }],
    });
    expect(tx.product.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ sku: "ZERO", name: "Title ZERO", isActive: true }),
      ],
    });
  });

  it("provisions zero-quantity SKUs so the board can show the full OSF set", async () => {
    await provisionOsfProducts(tx as never, "company-a", [item("ZERO", "Brand Z", "vendor-z", 0)]);
    expect(tx.brand.createMany).toHaveBeenCalledTimes(1);
    expect(tx.product.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ sku: "ZERO", isActive: true })],
    });
  });
});
