import { describe, expect, it } from "vitest";

import {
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
