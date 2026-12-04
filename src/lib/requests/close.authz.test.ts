import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/guards", () => ({
  requireStaffPermission: vi.fn(),
}));

const tx = {
  $queryRaw: vi.fn(),
  availabilityOffer: { findMany: vi.fn(), updateMany: vi.fn() },
  availabilityChange: { create: vi.fn() },
  supplierRequest: { updateMany: vi.fn() },
  user: { findMany: vi.fn() },
};

vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    requestItem: { findMany: vi.fn() },
    supplierRequest: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createUserNotification: vi.fn() }));

import { Prisma } from "@/generated/prisma/client";
import { AuthorizationError } from "@/lib/auth/errors";
import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { createUserNotification } from "@/lib/notifications";

import { closeNotSelectedOffers, withdrawSupplierRequest } from "./close";
import { OFFER_NOT_SELECTED_REASON, REQUEST_WITHDRAWN_REASON } from "./closure-reasons";
import { RequestDomainError } from "./errors";

const requirePerm = vi.mocked(requireStaffPermission);
const staff = {
  id: "u1",
  companyId: "co_1",
  role: "STAFF" as const,
  supplierId: null,
  email: "s@x.com",
  name: "Staff",
  isActive: true,
};

function offer(overrides: Record<string, unknown> = {}) {
  return {
    id: "off_1",
    status: "SUBMITTED",
    version: 3,
    quantityDeclared: new Prisma.Decimal(10),
    quantityOrderedActive: new Prisma.Decimal(0),
    ...overrides,
  };
}

describe("closeNotSelectedOffers authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.user.findMany.mockResolvedValue([{ id: "sup_user" }]);
    tx.availabilityOffer.updateMany.mockResolvedValue({ count: 1 });
  });

  it("requires ALLOCATE_ORDER", async () => {
    requirePerm.mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"));
    await expect(closeNotSelectedOffers({ requestItemIds: ["ri_1"] })).rejects.toBeInstanceOf(AuthorizationError);
    expect(requirePerm).toHaveBeenCalledWith("ALLOCATE_ORDER");
    expect(prisma.requestItem.findMany).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND for another company's lines (scoped by session company)", async () => {
    requirePerm.mockResolvedValue(staff);
    vi.mocked(prisma.requestItem.findMany).mockResolvedValue([] as never);
    await expect(closeNotSelectedOffers({ requestItemIds: ["ri_other"] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(prisma.requestItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["ri_other"] }, companyId: "co_1" } }),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("closes an open offer with nothing ordered and tells the supplier", async () => {
    requirePerm.mockResolvedValue(staff);
    vi.mocked(prisma.requestItem.findMany).mockResolvedValue([
      { id: "ri_1", supplierId: "sup_1", supplierRequestId: "sr_1", product: { name: "Serum" }, availabilityOffer: { id: "off_1" } },
    ] as never);
    tx.availabilityOffer.findMany.mockResolvedValue([offer()]);

    const result = await closeNotSelectedOffers({ requestItemIds: ["ri_1"] });

    expect(result).toEqual({ closedCount: 1, skippedCount: 0 });
    expect(tx.availabilityOffer.updateMany).toHaveBeenCalledWith({
      where: { id: "off_1", version: 3, quantityOrderedActive: 0 },
      data: expect.objectContaining({ status: "CANCELLED", cancelReason: OFFER_NOT_SELECTED_REASON }),
    });
    expect(createUserNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: "sup_user", title: "Not selected this time" }));
  });

  it("never closes an offer that is part of a purchase order", async () => {
    requirePerm.mockResolvedValue(staff);
    vi.mocked(prisma.requestItem.findMany).mockResolvedValue([
      { id: "ri_1", supplierId: "sup_1", supplierRequestId: "sr_1", product: { name: "Serum" }, availabilityOffer: { id: "off_1" } },
    ] as never);
    tx.availabilityOffer.findMany.mockResolvedValue([offer({ quantityOrderedActive: new Prisma.Decimal(4) })]);

    const result = await closeNotSelectedOffers({ requestItemIds: ["ri_1"] });

    expect(result).toEqual({ closedCount: 0, skippedCount: 1 });
    expect(tx.availabilityOffer.updateMany).not.toHaveBeenCalled();
    expect(createUserNotification).not.toHaveBeenCalled();
  });
});

describe("withdrawSupplierRequest authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.user.findMany.mockResolvedValue([{ id: "sup_user" }]);
    tx.supplierRequest.updateMany.mockResolvedValue({ count: 1 });
    tx.availabilityOffer.updateMany.mockResolvedValue({ count: 1 });
  });

  it("requires SEND_SUPPLIER_REQUEST", async () => {
    requirePerm.mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"));
    await expect(withdrawSupplierRequest({ supplierRequestId: "sr_1" })).rejects.toBeInstanceOf(AuthorizationError);
    expect(requirePerm).toHaveBeenCalledWith("SEND_SUPPLIER_REQUEST");
  });

  it("returns NOT_FOUND for another company's request", async () => {
    requirePerm.mockResolvedValue(staff);
    vi.mocked(prisma.supplierRequest.findFirst).mockResolvedValue(null);
    await expect(withdrawSupplierRequest({ supplierRequestId: "sr_other" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(prisma.supplierRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "sr_other", companyId: "co_1" } }),
    );
  });

  it("rejects an already closed request", async () => {
    requirePerm.mockResolvedValue(staff);
    vi.mocked(prisma.supplierRequest.findFirst).mockResolvedValue({
      id: "sr_1", status: "CLOSED", supplierId: "sup_1", brand: { name: "AXIS-Y" }, items: [],
    } as never);
    await expect(withdrawSupplierRequest({ supplierRequestId: "sr_1" })).rejects.toBeInstanceOf(RequestDomainError);
  });

  it("closes the request, cancels open offers, and notifies the supplier", async () => {
    requirePerm.mockResolvedValue(staff);
    vi.mocked(prisma.supplierRequest.findFirst).mockResolvedValue({
      id: "sr_1", status: "NEW", supplierId: "sup_1", brand: { name: "AXIS-Y" },
      items: [{ availabilityOffer: { id: "off_1" } }, { availabilityOffer: null }],
    } as never);
    tx.availabilityOffer.findMany.mockResolvedValue([offer({ status: "DRAFT" })]);

    const result = await withdrawSupplierRequest({ supplierRequestId: "sr_1" });

    expect(result).toEqual({ id: "sr_1", closedOfferCount: 1 });
    expect(tx.supplierRequest.updateMany).toHaveBeenCalledWith({
      where: { id: "sr_1", status: "NEW" },
      data: expect.objectContaining({ status: "CLOSED", cancelReason: REQUEST_WITHDRAWN_REASON }),
    });
    expect(createUserNotification).toHaveBeenCalledWith(expect.objectContaining({ title: "Request closed" }));
  });
});
