import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/guards", () => ({
  requireSupplierIdentity: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    supplier: { findFirst: vi.fn() },
    brand: { findMany: vi.fn(), count: vi.fn() },
    supplierRequest: { findMany: vi.fn() },
    supplierBrand: { deleteMany: vi.fn(), createMany: vi.fn() },
    auditLog: { create: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(async (operation: (tx: unknown) => Promise<unknown>) => {
      const { prisma } = await import("@/lib/db");
      return operation(prisma);
    }),
  },
}));

import { AuthorizationError } from "@/lib/auth/errors";
import { requireSupplierIdentity } from "@/lib/auth/guards";
import {
  getOwnSupplierProfile,
  updateOwnSupplierProfile,
} from "./supplier-self";

const requireSupplierMock = vi.mocked(requireSupplierIdentity);

describe("supplier self-service authorization", () => {
  beforeEach(() => {
    requireSupplierMock.mockReset();
  });

  it("denies profile read when the identity guard fails (disabled/cross-role)", async () => {
    requireSupplierMock.mockRejectedValueOnce(
      new AuthorizationError("FORBIDDEN"),
    );
    await expect(getOwnSupplierProfile()).rejects.toBeInstanceOf(
      AuthorizationError,
    );
  });

  it("denies profile update when the identity guard fails", async () => {
    requireSupplierMock.mockRejectedValueOnce(
      new AuthorizationError("FORBIDDEN"),
    );
    await expect(
      updateOwnSupplierProfile({
        name: "Acme",
        supportsAllBrands: false,
        brandIds: [],
      }),
    ).rejects.toBeInstanceOf(AuthorizationError);
  });

  const owner = {
    id: "usr_s",
    companyId: "co_1",
    role: "SUPPLIER" as const,
    supplierId: "sup_owned",
    email: "s@example.com",
    name: "S",
    isActive: true,
  };
  const row = { id: "sup_owned", name: "Acme", supportsAllBrands: false, brands: [{ brandId: "b_admin" }] };

  it.each(["PENDING_REVIEW", "ACTIVE"])("lets a %s supplier save details but never change brands", async (status) => {
    requireSupplierMock.mockResolvedValueOnce(owner);
    const { prisma } = await import("@/lib/db");
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "sup_owned" }]);
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue({ ...row, status } as never);
    prisma.supplier.update = vi.fn();

    await updateOwnSupplierProfile({ name: "Acme Ltd", supportsAllBrands: true, brandIds: ["b_other"] });

    expect(prisma.supplier.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({ supportsAllBrands: expect.anything() }),
      }),
    );
    expect(prisma.supplierBrand.deleteMany).not.toHaveBeenCalled();
    expect(prisma.supplierBrand.createMany).not.toHaveBeenCalled();
  });

  it.each(["INACTIVE", "REJECTED"])("denies a %s supplier", async (status) => {
    requireSupplierMock.mockResolvedValue(owner);
    const { prisma } = await import("@/lib/db");
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "sup_owned" }]);
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue({ ...row, status } as never);

    await expect(getOwnSupplierProfile()).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      updateOwnSupplierProfile({ name: "Acme", supportsAllBrands: false, brandIds: [] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("uses supplierId from authenticated user, not client input", async () => {
    requireSupplierMock.mockResolvedValueOnce({
      id: "usr_s",
      companyId: "co_1",
      role: "SUPPLIER",
      supplierId: "sup_owned",
      email: "s@example.com",
      name: "S",
      isActive: true,
    });

    const { prisma } = await import("@/lib/db");
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "sup_owned" }]);
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue(null);

    await expect(
      updateOwnSupplierProfile({
        name: "Hacked",
        supportsAllBrands: false,
        brandIds: [],
        supplierId: "sup_other",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(prisma.supplier.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "sup_owned", companyId: "co_1" },
      }),
    );
  });
});
