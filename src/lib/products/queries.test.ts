import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/guards", () => ({ requireStaffPermission: vi.fn() }));

const database = vi.hoisted(() => ({
  product: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  brand: { findMany: vi.fn() },
  $transaction: vi.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
}));

vi.mock("@/lib/db", () => ({ prisma: database }));

import { AuthorizationError } from "@/lib/auth/errors";
import { requireStaffPermission } from "@/lib/auth/guards";
import { getProduct, listProducts } from "./queries";

const companyId = "company-1";
const brand = { id: "brand-1", name: "Anua" };
const user = { id: "user-1", email: "staff@example.test", name: null, companyId, supplierId: null, isActive: true } as const;
const product = { id: "product-1", sku: "AN01", name: "Serum", brand };
const photo = {
  status: "APPROVED",
  mappedSku: product.sku,
  imageUrl: "https://cdn.shopify.com/s/files/serum.jpg",
  imageAlt: "Serum bottle",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaffPermission).mockResolvedValue({ ...user, role: "STAFF" });
  database.product.findFirst.mockResolvedValue({ ...product, catalogueMedia: photo });
});

describe("staff product queries", () => {
  it("lists company product brands independently of search, selected brand, and pagination", async () => {
    database.product.count.mockResolvedValue(0);
    database.product.findMany.mockResolvedValue([]);
    database.brand.findMany.mockResolvedValue([brand]);

    const result = await listProducts({ brandId: "other-brand", q: "serum", page: 2, masterStatus: "PROVISIONAL" });

    const where = expect.objectContaining({ companyId, brandId: "other-brand", masterStatus: "PROVISIONAL", OR: expect.any(Array) });
    expect(database.product.count).toHaveBeenCalledWith({ where });
    expect(database.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 20, take: 20 }));
    expect(database.brand.findMany).toHaveBeenCalledWith({
      where: { companyId, products: { some: { companyId, companyCatalogueItem: { is: null } } } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    expect(result).toMatchObject({ brands: [brand], items: [], brandId: "other-brand" });
  });

  it("returns only approved Shopify photos for the exact current SKU", async () => {
    const rows = [
      photo,
      { ...photo, mappedSku: "old-sku" },
      { ...photo, status: "NEEDS_REVIEW" },
      { ...photo, imageUrl: "https://example.test/serum.jpg" },
      null,
    ];
    database.product.count.mockResolvedValue(rows.length);
    database.product.findMany.mockResolvedValue(rows.map((catalogueMedia) => ({ ...product, catalogueMedia })));
    database.brand.findMany.mockResolvedValue([brand]);

    const result = await listProducts({});

    expect(result.items.map((item) => item.photo)).toEqual([
      { url: photo.imageUrl, alt: photo.imageAlt }, null, null, null, null,
    ]);
  });

  it("keeps Admin purchasing search separate from company-only catalogue entries", async () => {
    vi.mocked(requireStaffPermission).mockResolvedValueOnce({ ...user, role: "ADMIN" });
    database.product.count.mockResolvedValue(0);
    database.product.findMany.mockResolvedValue([]);
    database.brand.findMany.mockResolvedValue([]);

    await listProducts({ q: "serum" });

    expect(database.product.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        companyId,
        AND: [{ OR: [
          { companyCatalogueItem: { is: null } },
          { osfImportLines: { some: { companyId } } },
        ] }],
        OR: expect.any(Array),
      }),
    });
  });

  it("loads detail in the user's company and exposes the refresh control only to Admin", async () => {
    expect(await getProduct(product.id)).toMatchObject({
      photo: { url: photo.imageUrl, alt: photo.imageAlt },
      photoNeedsReview: false,
      canRefreshPhoto: false,
    });
    expect(database.product.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: product.id, companyId, companyCatalogueItem: { is: null } },
    }));

    vi.mocked(requireStaffPermission).mockResolvedValueOnce({ ...user, role: "ADMIN" });
    database.product.findFirst.mockResolvedValueOnce({ ...product, catalogueMedia: { ...photo, status: "NEEDS_REVIEW" } });
    expect(await getProduct(product.id)).toMatchObject({ photo: null, photoNeedsReview: true, canRefreshPhoto: true });
  });

  it("requires product permission before loading either product or brand data", async () => {
    vi.mocked(requireStaffPermission).mockRejectedValue(new AuthorizationError("FORBIDDEN"));

    await expect(listProducts({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getProduct(product.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(requireStaffPermission).toHaveBeenNthCalledWith(1, "MANAGE_PRODUCTS");
    expect(requireStaffPermission).toHaveBeenNthCalledWith(2, "MANAGE_PRODUCTS");
    expect(database.$transaction).not.toHaveBeenCalled();
    expect(database.product.findFirst).not.toHaveBeenCalled();
  });
});
