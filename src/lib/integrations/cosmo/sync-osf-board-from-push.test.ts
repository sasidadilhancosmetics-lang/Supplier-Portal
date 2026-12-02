import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/id", () => ({ createId: vi.fn(() => "generated") }));

import { syncOsfBoardFromOsfPush } from "./sync-osf-board-from-push";

function client() {
  return {
    osfWorkingItem: {
      findMany: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    productCatalogueMedia: { upsert: vi.fn() },
    cosmoSyncState: { upsert: vi.fn() },
  };
}

describe("syncOsfBoardFromOsfPush", () => {
  const tx = client();

  beforeEach(() => {
    vi.resetAllMocks();
    tx.osfWorkingItem.findMany.mockResolvedValue([]);
    tx.osfWorkingItem.createMany.mockResolvedValue({ count: 0 });
    tx.osfWorkingItem.count.mockResolvedValue(1);
    tx.cosmoSyncState.upsert.mockResolvedValue({});
    tx.productCatalogueMedia.upsert.mockResolvedValue({});
  });

  it("creates board rows from the OSF push payload", async () => {
    const sentAt = new Date("2026-11-30T12:00:00.000Z");
    const updated = await syncOsfBoardFromOsfPush(tx as never, {
      companyId: "portal",
      sourceUpdatedAt: sentAt,
      items: [{
        lineKey: "1",
        sku: "ANU03_1",
        description: "Anua serum",
        barcode: undefined,
        brand: { cosmoVendorId: "v1", name: "Anua" },
        priorities: { erp1: "High", erp2: null },
        quantity: { totalOrderQty: 107 },
        snapshot: { totalStock: 40, totalRop: 200 },
        imageUrl: "https://cdn.shopify.com/photo.png",
      }],
      mapped: [{
        sourceIndex: 0,
        lineKey: "1",
        sku: "ANU03_1",
        descriptionSnapshot: "Anua serum",
        cosmoVendorId: "v1",
        brandNameSnapshot: "Anua",
        erp1Priority: "High",
        erp2Priority: null,
        quantityProposed: 107,
        quantityPlanned: 107,
        mappingStatus: "MATCHED_SKU",
        brandId: "brand",
        productId: "product",
      }],
    });

    expect(updated).toBe(1);
    expect(tx.osfWorkingItem.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          sku: "ANU03_1",
          reorderQty: "107",
          stockOnHand: "40",
          rop: "200",
          brandId: "brand",
          productId: "product",
          sourceUpdatedAt: sentAt,
        }),
      ],
      skipDuplicates: true,
    });
    expect(tx.productCatalogueMedia.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          productId: "product",
          imageUrl: "https://cdn.shopify.com/photo.png",
          status: "APPROVED",
          cosmoProductItemId: "osf-push:ANU03_1",
          shopifyProductId: "osf-push:ANU03_1",
          shopifyVariantId: "osf-push:ANU03_1",
        }),
      }),
    );
    expect(tx.cosmoSyncState.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId_purpose: { companyId: "portal", purpose: "OSF_WORKING_SET" } },
      update: expect.objectContaining({ lastItemCount: 1, lastErrorCode: null }),
    }));
  });

  it("skips older snapshots", async () => {
    tx.osfWorkingItem.findMany.mockResolvedValue([{
      id: "existing",
      sku: "A",
      sourceUpdatedAt: new Date("2026-12-01T00:00:00.000Z"),
    }]);
    tx.osfWorkingItem.count.mockResolvedValue(42);
    const updated = await syncOsfBoardFromOsfPush(tx as never, {
      companyId: "portal",
      sourceUpdatedAt: new Date("2026-11-30T12:00:00.000Z"),
      items: [{
        lineKey: "1",
        sku: "A",
        description: "A",
        barcode: undefined,
        brand: { cosmoVendorId: "v", name: "B" },
        quantity: { totalOrderQty: 1 },
      }],
      mapped: [{
        sourceIndex: 0,
        lineKey: "1",
        sku: "A",
        descriptionSnapshot: "A",
        cosmoVendorId: "v",
        brandNameSnapshot: "B",
        erp1Priority: null,
        erp2Priority: null,
        quantityProposed: 1,
        quantityPlanned: 1,
        mappingStatus: "MATCHED_SKU",
        brandId: "b",
        productId: "p",
      }],
    });
    expect(updated).toBe(42);
    expect(tx.osfWorkingItem.createMany).not.toHaveBeenCalled();
    expect(tx.osfWorkingItem.update).not.toHaveBeenCalled();
  });

  it("keeps board success when photo upserts fail", async () => {
    tx.osfWorkingItem.count.mockResolvedValue(3);
    tx.productCatalogueMedia.upsert.mockRejectedValue(new Error("media boom"));
    const updated = await syncOsfBoardFromOsfPush(tx as never, {
      companyId: "portal",
      sourceUpdatedAt: new Date("2026-12-02T00:00:00.000Z"),
      items: [{
        lineKey: "1",
        sku: "A",
        description: "A",
        barcode: undefined,
        brand: { cosmoVendorId: "v", name: "B" },
        quantity: { totalOrderQty: 1 },
        imageUrl: "https://cdn.shopify.com/a.png",
      }],
      mapped: [{
        sourceIndex: 0,
        lineKey: "1",
        sku: "A",
        descriptionSnapshot: "A",
        cosmoVendorId: "v",
        brandNameSnapshot: "B",
        erp1Priority: null,
        erp2Priority: null,
        quantityProposed: 1,
        quantityPlanned: 1,
        mappingStatus: "MATCHED_SKU",
        brandId: "b",
        productId: "p",
      }],
    });
    expect(updated).toBe(3);
    expect(tx.cosmoSyncState.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ lastErrorCode: null, lastItemCount: 3 }),
      }),
    );
  });
});
