import { describe, expect, it } from "vitest";

import {
  formatOfferDelivery,
  productOfferStatusLabel,
} from "./status-labels";

describe("productOfferStatusLabel", () => {
  it("uses plain language for inbox statuses", () => {
    expect(productOfferStatusLabel("SUBMITTED")).toBe("Waiting");
    expect(productOfferStatusLabel("ACCEPTED")).toBe("Accepted");
    expect(productOfferStatusLabel("CONVERTED_TO_ORDER")).toBe("Order placed");
    expect(productOfferStatusLabel("STAFF_NOT_INTERESTED")).toBe("Rejected");
  });
});

describe("formatOfferDelivery", () => {
  it("shows Immediate or a date", () => {
    expect(
      formatOfferDelivery({ deliveryImmediate: true, availableDate: null }),
    ).toBe("Immediate");
    expect(
      formatOfferDelivery({
        deliveryImmediate: false,
        availableDate: new Date("2026-12-10T00:00:00.000Z"),
      }),
    ).toMatch(/2026/);
  });
});
