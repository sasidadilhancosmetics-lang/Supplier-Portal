import { beforeEach, describe, expect, it, vi } from "vitest";

import { syncOsfBoardFromOsfPush } from "./sync-osf-board-from-push";

const tx = {
  osfWorkingItem: { findUnique: vi.fn(), upsert: vi.fn() },
  cosmoSyncState: { upsert: vi.fn() },
};

beforeEach(() => {
  vi.resetAllMocks();
  tx.osfWorkingItem.findUnique.mockResolvedValue(null);
  tx.osfWorkingItem.upsert.mockResolvedValue({});
  tx.cosmoSyncState.upsert.mockResolvedValue({});
});

describe("syncOsfBoardFromOsfPush", () => {
  it("upserts board rows from the existing OSF push payload", async () => {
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
    expect(tx.osfWorkingItem.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        sku: "ANU03_1",
        reorderQty: "107",
        stockOnHand: "40",
        rop: "200",
        brandId: "brand",
        productId: "product",
        sourceUpdatedAt: sentAt,
      }),
    }));
    expect(tx.cosmoSyncState.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId_purpose: { companyId: "portal", purpose: "OSF_WORKING_SET" } },
    }));
  });

  it("skips older snapshots", async () => {
    tx.osfWorkingItem.findUnique.mockResolvedValue({
      sourceUpdatedAt: new Date("2026-12-01T00:00:00.000Z"),
    });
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
    expect(updated).toBe(0);
    expect(tx.osfWorkingItem.upsert).not.toHaveBeenCalled();
  });
});
