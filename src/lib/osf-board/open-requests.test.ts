import { describe, expect, it } from "vitest";

import {
  leftToOrderQty,
  onOrderQuantity,
  osfOpenRequestBadgeLabel,
  summarizeOpenRequestsByProduct,
} from "./open-requests-summary";

describe("osfOpenRequestBadgeLabel", () => {
  it("returns null when missing or empty", () => {
    expect(osfOpenRequestBadgeLabel(null)).toBeNull();
    expect(osfOpenRequestBadgeLabel(undefined)).toBeNull();
    expect(osfOpenRequestBadgeLabel({ count: 0, latestStatus: "NEW" })).toBeNull();
  });

  it("labels one vs many open requests", () => {
    expect(osfOpenRequestBadgeLabel({ count: 1, latestStatus: "NEW" })).toBe(
      "Request open",
    );
    expect(osfOpenRequestBadgeLabel({ count: 3, latestStatus: "RESPONDED" })).toBe(
      "3 open requests",
    );
  });
});

describe("summarizeOpenRequestsByProduct", () => {
  it("counts distinct open requests per product and picks latest status", () => {
    const older = new Date("2026-12-01T10:00:00.000Z");
    const newer = new Date("2026-12-03T10:00:00.000Z");
    const map = summarizeOpenRequestsByProduct([
      {
        productId: "p1",
        supplierRequestId: "r1",
        status: "NEW",
        sentAt: older,
        createdAt: older,
      },
      {
        productId: "p1",
        supplierRequestId: "r2",
        status: "RESPONDED",
        sentAt: newer,
        createdAt: newer,
      },
      {
        productId: "p1",
        supplierRequestId: "r1",
        status: "PARTIALLY_RESPONDED",
        sentAt: newer,
        createdAt: older,
      },
      {
        productId: "p2",
        supplierRequestId: "r3",
        status: "NEW",
        sentAt: null,
        createdAt: older,
      },
    ]);

    expect(map.get("p1")).toEqual({ count: 2, latestStatus: "RESPONDED" });
    expect(map.get("p2")).toEqual({ count: 1, latestStatus: "NEW" });
  });

  it("ignores blank product or request ids", () => {
    const at = new Date("2026-12-01T10:00:00.000Z");
    const map = summarizeOpenRequestsByProduct([
      {
        productId: "",
        supplierRequestId: "r1",
        status: "NEW",
        sentAt: at,
        createdAt: at,
      },
      {
        productId: "p1",
        supplierRequestId: "",
        status: "NEW",
        sentAt: at,
        createdAt: at,
      },
    ]);
    expect(map.size).toBe(0);
  });
});

describe("onOrderQuantity", () => {
  it("keeps receipts the last OSF push has not seen, drops the ones it has", () => {
    const line = {
      quantityOrdered: "10",
      quantityCancelled: "1",
      deliveryItems: [
        { quantityDelivered: "3", delivery: { verifiedAt: new Date("2026-12-01") } },
        { quantityDelivered: "2", delivery: { verifiedAt: new Date("2026-12-05") } },
      ],
    };
    expect(onOrderQuantity([line], new Date("2026-12-03"))).toBe(6);
    expect(onOrderQuantity([line], new Date("2026-12-06"))).toBe(4);
  });
});

describe("leftToOrderQty", () => {
  it("subtracts what is on order and pre-fills nothing when none is left", () => {
    expect(leftToOrderQty("68")).toBe("68");
    expect(leftToOrderQty("68", "40")).toBe("28");
    expect(leftToOrderQty("5", "9")).toBe("");
  });
});
