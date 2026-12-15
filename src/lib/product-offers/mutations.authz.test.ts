import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/guards", () => ({
  requireSupplier: vi.fn(),
  requireStaffPermission: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    supplier: { findFirst: vi.fn() },
    brand: { findFirst: vi.fn() },
    productOffer: {
      create: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    productOfferItem: { create: vi.fn(), update: vi.fn() },
    productOfferMedia: { create: vi.fn() },
    product: { create: vi.fn() },
    purchaseOrder: { findFirst: vi.fn() },
    orderItem: { create: vi.fn() },
    user: { findMany: vi.fn() },
    idempotencyKey: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("@/lib/audit", () => ({
  writeAuditLog: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  createUserNotification: vi.fn(),
}));

vi.mock("@/lib/orders/order-number", () => ({
  createPurchaseOrderWithUniqueNumber: vi.fn(),
}));

vi.mock("./eligibility", () => ({
  isCatalogueProductEligible: vi.fn(),
}));

vi.mock("./line-match", () => ({
  offerLineFacts: vi.fn(),
}));

import { AuthorizationError } from "@/lib/auth/errors";
import {
  requireStaffPermission,
  requireSupplier,
} from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { createUserNotification } from "@/lib/notifications";
import { createPurchaseOrderWithUniqueNumber } from "@/lib/orders/order-number";

import { isCatalogueProductEligible } from "./eligibility";
import { offerLineFacts } from "./line-match";
import {
  acceptProductOffer,
  placeProductOfferOrder,
  rejectProductOffer,
  submitProductOffer,
} from "./mutations";
import { ProductOfferDomainError } from "./errors";

const supplierUser = {
  id: "usr_sup",
  companyId: "co_1",
  role: "SUPPLIER" as const,
  supplierId: "sup_1",
  email: "sup@example.com",
  name: "Supplier",
  isActive: true,
};

const staffUser = {
  id: "usr_staff",
  companyId: "co_1",
  role: "STAFF" as const,
  supplierId: null,
  email: "staff@example.com",
  name: "Staff",
  isActive: true,
};

describe("product offer authz", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (fn as any)(prisma),
    );
    vi.mocked(requireSupplier).mockResolvedValue(supplierUser);
    vi.mocked(requireStaffPermission).mockResolvedValue(staffUser);
  });

  it("blocks submit without supplier session", async () => {
    vi.mocked(requireSupplier).mockRejectedValueOnce(
      new AuthorizationError("FORBIDDEN"),
    );
    await expect(
      submitProductOffer({
        lines: [
          {
            kind: "catalogue",
            productId: "p1",
            quantity: "1",
            unitPrice: "10",
            deliveryImmediate: true,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("returns NOT_FOUND when staff rejects another company offer", async () => {
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue(null);
    await expect(
      rejectProductOffer({ productOfferId: "offer_x" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(writeAuditLog).not.toHaveBeenCalled();
    expect(createUserNotification).not.toHaveBeenCalled();
  });

  const waitingOffer = {
    id: "offer_1",
    status: "SUBMITTED",
    supplierId: "sup_1",
    companyId: "co_1",
    supplier: { id: "sup_1", name: "Buddy", status: "ACTIVE", supportsAllBrands: false },
    items: [{ id: "item_1", productId: "prod_1", proposedName: null }],
  };

  it("accepts a waiting offer without creating a purchase order", async () => {
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue(waitingOffer as never);
    vi.mocked(offerLineFacts).mockResolvedValue({ ready: true } as never);
    vi.mocked(prisma.productOffer.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: "usr_sup" }] as never);

    await expect(
      acceptProductOffer({ productOfferId: "offer_1", idempotencyKey: "11111111-1111-4111-8111-111111111111" }),
    ).resolves.toEqual({ productOfferId: "offer_1" });

    expect(prisma.productOffer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "ACCEPTED" }) }),
    );
    expect(createPurchaseOrderWithUniqueNumber).not.toHaveBeenCalled();
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it("blocks accept while a line is not linked or assigned", async () => {
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue(waitingOffer as never);
    vi.mocked(offerLineFacts).mockResolvedValue({ ready: false } as never);

    await expect(
      acceptProductOffer({ productOfferId: "offer_1", idempotencyKey: "11111111-1111-4111-8111-111111111111" }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(prisma.productOffer.updateMany).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND when staff accepts another company offer", async () => {
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue(null);
    await expect(
      acceptProductOffer({ productOfferId: "offer_x", idempotencyKey: "11111111-1111-4111-8111-111111111111" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("places a SENT purchase order from an accepted offer", async () => {
    vi.mocked(prisma.idempotencyKey.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.idempotencyKey.create).mockResolvedValue({} as never);
    vi.mocked(prisma.idempotencyKey.update).mockResolvedValue({} as never);
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue({
      id: "offer_1",
      status: "ACCEPTED",
      supplierId: "sup_1",
      companyId: "co_1",
      supplier: {
        id: "sup_1",
        name: "Buddy",
        status: "ACTIVE",
        externalId: "cosmo_sup_1",
      },
      items: [
        {
          id: "item_1",
          productId: "prod_1",
          proposedName: null,
          proposedBrandId: null,
          quantityOffered: { toString: () => "5" },
          unitPrice: { toString: () => "12.50" },
          currencyCode: "LKR",
          deliveryImmediate: true,
          availableDate: null,
        },
      ],
    } as never);
    vi.mocked(prisma.productOffer.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(createPurchaseOrderWithUniqueNumber).mockResolvedValue({
      id: "po_1",
      orderNumber: "PO-TEST",
    });
    vi.mocked(prisma.orderItem.create).mockResolvedValue({} as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "usr_sup" },
    ] as never);

    const result = await placeProductOfferOrder({
      productOfferId: "offer_1",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    });

    expect(result).toEqual({
      purchaseOrderId: "po_1",
      orderNumber: "PO-TEST",
      productOfferId: "offer_1",
    });
    expect(createPurchaseOrderWithUniqueNumber).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        productOfferId: "offer_1",
        status: "SENT",
      }),
    );
    expect(writeAuditLog).toHaveBeenCalled();
    expect(createUserNotification).toHaveBeenCalled();
  });

  it("rejects placing an order when the offer is not accepted", async () => {
    vi.mocked(prisma.idempotencyKey.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.idempotencyKey.create).mockResolvedValue({} as never);
    vi.mocked(prisma.productOffer.findFirst).mockResolvedValue({
      id: "offer_1",
      status: "SUBMITTED",
      supplierId: "sup_1",
      companyId: "co_1",
      supplier: { id: "sup_1", name: "Buddy", status: "ACTIVE" },
      items: [],
    } as never);

    await expect(
      placeProductOfferOrder({
        productOfferId: "offer_1",
        idempotencyKey: "11111111-1111-4111-8111-111111111112",
      }),
    ).rejects.toBeInstanceOf(ProductOfferDomainError);

    expect(createPurchaseOrderWithUniqueNumber).not.toHaveBeenCalled();
  });

  it("validates catalogue eligibility on submit", async () => {
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue({
      id: "sup_1",
      status: "ACTIVE",
      name: "Buddy",
    } as never);
    vi.mocked(isCatalogueProductEligible).mockResolvedValue(false);

    await expect(
      submitProductOffer({
        lines: [
          {
            kind: "catalogue",
            productId: "p_bad",
            quantity: "2",
            unitPrice: "9.00",
            deliveryImmediate: true,
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
