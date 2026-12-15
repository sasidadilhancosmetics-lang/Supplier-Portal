import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/guards", () => ({ requireStaffPermission: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: vi.fn(),
    productOffer: { findFirst: vi.fn() },
    supplier: { findFirst: vi.fn() },
    productOfferItem: { findFirst: vi.fn(), update: vi.fn() },
    supplierBrand: { createMany: vi.fn() },
    supplierCatalogueSkuExclusion: { deleteMany: vi.fn() },
  },
}));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/suppliers/locking", () => ({ lockSuppliers: vi.fn() }));
vi.mock("@/lib/osf-imports/suggestion-remap", () => ({ remapOsfRequestSuggestionsForCosmoIds: vi.fn() }));
vi.mock("./line-match", () => ({ offerLineFacts: vi.fn() }));

import { AuthorizationError } from "@/lib/auth/errors";
import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { lockSuppliers } from "@/lib/suppliers/locking";

import { assignOfferLine } from "./assign";
import { offerLineFacts } from "./line-match";

const staff = { id: "u1", companyId: "co_1", role: "STAFF" } as never;
const input = { productOfferId: "o1", itemId: "i1", action: "BRAND" as const };

describe("assignOfferLine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireStaffPermission).mockResolvedValue(staff);
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (fn as any)(prisma),
    );
    vi.mocked(lockSuppliers).mockResolvedValue([{ id: "sup_1" }] as never);
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue({ supplierId: "sup_1", status: "SUBMITTED" } as never);
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue({ id: "sup_1", supportsAllBrands: false, externalId: null } as never);
    vi.mocked(prisma.productOfferItem.findFirst).mockResolvedValue({ id: "i1", productId: null } as never);
  });

  it("denies staff without MANAGE_SUPPLIERS", async () => {
    vi.mocked(requireStaffPermission).mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"));
    await expect(assignOfferLine(input)).rejects.toBeInstanceOf(AuthorizationError);
    expect(prisma.supplierBrand.createMany).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND for another company's offer", async () => {
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue(null);
    await expect(assignOfferLine(input)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(prisma.supplierBrand.createMany).not.toHaveBeenCalled();
  });

  it("assigns an existing, unassigned brand to the offering supplier only", async () => {
    vi.mocked(offerLineFacts).mockResolvedValue({ brand: { id: "b1", name: "Cerave" }, brandAssigned: false } as never);
    await assignOfferLine(input);
    expect(prisma.supplierBrand.createMany).toHaveBeenCalledWith({
      data: [{ supplierId: "sup_1", brandId: "b1" }],
      skipDuplicates: true,
    });
  });

  it("refuses to assign a brand we do not have", async () => {
    vi.mocked(offerLineFacts).mockResolvedValue({ brand: null, brandAssigned: false } as never);
    await expect(assignOfferLine(input)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(prisma.supplierBrand.createMany).not.toHaveBeenCalled();
  });

  it("links and restores a matched item only after the brand is assigned", async () => {
    vi.mocked(offerLineFacts).mockResolvedValueOnce({
      brand: { id: "b1", name: "Cerave" }, brandAssigned: false,
      product: { id: "p1" }, productHidden: false,
    } as never);
    await expect(assignOfferLine({ ...input, action: "ITEM" })).rejects.toMatchObject({ code: "VALIDATION" });

    vi.mocked(offerLineFacts).mockResolvedValueOnce({
      brand: { id: "b1", name: "Cerave" }, brandAssigned: true,
      product: { id: "p1" }, productHidden: true,
    } as never);
    await assignOfferLine({ ...input, action: "ITEM" });
    expect(prisma.supplierCatalogueSkuExclusion.deleteMany).toHaveBeenCalled();
    expect(prisma.productOfferItem.update).toHaveBeenCalledWith({ where: { id: "i1" }, data: { productId: "p1" } });
  });
});
