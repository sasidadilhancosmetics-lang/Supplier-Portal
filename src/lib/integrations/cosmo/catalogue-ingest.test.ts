import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, authenticate, checkBinding, touch, lockCompanyCatalogue } = vi.hoisted(() => ({
  db: {
    $transaction: vi.fn(),
    companyCatalogueItem: { findUnique: vi.fn(), upsert: vi.fn() },
    brand: { findMany: vi.fn(), create: vi.fn() },
    product: { findMany: vi.fn(), create: vi.fn() },
    productCatalogueMedia: { createMany: vi.fn() },
    cosmoSyncState: { upsert: vi.fn() },
  },
  authenticate: vi.fn(),
  checkBinding: vi.fn(),
  touch: vi.fn(),
  lockCompanyCatalogue: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/osf-imports/catalogue-lock", () => ({ lockCompanyCatalogue }));
vi.mock("./credentials", () => ({
  authenticateIntegrationCredential: authenticate,
  assertCosmoCompanyBinding: checkBinding,
  touchCredentialLastUsed: touch,
}));

import { ingestCompanyCatalogue } from "./catalogue-ingest";
import { COMPANY_CATALOGUE_VERSION } from "./catalogue-schema";

const prices = { standard: "14500", ogf: "13000.50", discount: "12500" };
const item = { cosmoProductItemId: "item", sku: "SKU", name: "Serum", brand: "Brand", prices };
const snapshot = {
  contractVersion: COMPANY_CATALOGUE_VERSION, cosmoCompanyId: "cosmo",
  observedAt: "2026-11-01T06:00:00.000Z", items: [item],
};

beforeEach(() => {
  vi.resetAllMocks();
  authenticate.mockResolvedValue({ id: "credential", companyId: "portal", cosmoCompanyId: "cosmo" });
  lockCompanyCatalogue.mockResolvedValue(true);
  db.$transaction.mockImplementation((callback) => callback(db));
  db.brand.findMany.mockResolvedValue([]);
  db.brand.create.mockResolvedValue({ id: "brand" });
  db.product.findMany.mockResolvedValue([]);
  db.product.create.mockResolvedValue({ id: "product" });
});

describe("Cosmo standing catalogue ingest", () => {
  it("uses a catalogue-purpose credential and writes independent price fields with no requirement delegate", async () => {
    expect(await ingestCompanyCatalogue("Bearer fixture", COMPANY_CATALOGUE_VERSION, snapshot)).toEqual({ updated: 1 });
    expect(authenticate).toHaveBeenCalledWith({ authorizationHeader: "Bearer fixture", purpose: "COMPANY_CATALOGUE" });
    expect(checkBinding).toHaveBeenCalledWith(expect.objectContaining({ companyId: "portal" }), "cosmo");
    expect(db.companyCatalogueItem.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        productId: "product",
        companyId: "portal",
        companyPrices: prices,
        stockOnHand: null,
        stockObservedAt: null,
      }),
    }));
  });

  it("stores optional Cosmo stock for Admin display only", async () => {
    const withStock = {
      ...snapshot,
      items: [{
        ...item,
        stock: { onHand: "42", observedAt: "2026-11-01T05:00:00.000Z" },
      }],
    };
    expect(await ingestCompanyCatalogue("Bearer fixture", COMPANY_CATALOGUE_VERSION, withStock)).toEqual({ updated: 1 });
    expect(db.companyCatalogueItem.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        stockOnHand: "42",
        stockObservedAt: new Date("2026-11-01T05:00:00.000Z"),
      }),
    }));
  });

  it("does not replace prices from a newer snapshot", async () => {
    db.companyCatalogueItem.findUnique.mockResolvedValue({
      cosmoCompanyId: "cosmo", cosmoProductItemId: "item", sourceUpdatedAt: new Date("2026-11-02"),
      product: { sku: "SKU", brand: { name: "Brand" } },
    });
    expect(await ingestCompanyCatalogue("Bearer fixture", COMPANY_CATALOGUE_VERSION, snapshot)).toEqual({ updated: 0 });
    expect(db.companyCatalogueItem.upsert).not.toHaveBeenCalled();
  });

  it("rejects duplicate product identities and invalid prices before a transaction", async () => {
    const load = (items: unknown[]) => ingestCompanyCatalogue("Bearer fixture", COMPANY_CATALOGUE_VERSION, { ...snapshot, items });
    await expect(load([item, item])).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(load([{ ...item, prices: { discount: "1.999" } }])).rejects.toMatchObject({ code: "VALIDATION" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
