import { describe, expect, it } from "vitest";

import {
  editableUnitPriceDefault,
  shouldCollapseAvailabilityEditor,
} from "@/lib/supplier/request-labels";

describe("editableUnitPriceDefault", () => {
  it("does not prefill the company counter while COUNTER_PENDING", () => {
    expect(
      editableUnitPriceDefault({
        status: "SUBMITTED",
        unitPrice: "90",
        supplierQuotedUnitPrice: "100",
        priceAgreement: { status: "COUNTER_PENDING", unitPrice: "90" },
      }),
    ).toBe("100");
  });

  it("falls back to empty when counter pending and no supplier quote known", () => {
    expect(
      editableUnitPriceDefault({
        status: "SUBMITTED",
        unitPrice: "90",
        supplierQuotedUnitPrice: null,
        priceAgreement: { status: "COUNTER_PENDING", unitPrice: "90" },
      }),
    ).toBe("");
  });

  it("uses agreed price after SUPPLIER_CONFIRMED", () => {
    expect(
      editableUnitPriceDefault({
        status: "SUBMITTED",
        unitPrice: "90",
        supplierQuotedUnitPrice: "100",
        priceAgreement: { status: "SUPPLIER_CONFIRMED", unitPrice: "90" },
      }),
    ).toBe("90");
  });

  it("defaults to supplier catalogue price when no offer quote exists", () => {
    expect(editableUnitPriceDefault(null, "125.00")).toBe("125.00");
    expect(
      editableUnitPriceDefault({
        status: "DRAFT",
        unitPrice: null,
        supplierQuotedUnitPrice: null,
        priceAgreement: null,
      }, "140.50"),
    ).toBe("140.50");
  });
});

describe("draft vs catalogue price", () => {
  it("prefers the live catalogue price over a stale draft", () => {
    expect(
      editableUnitPriceDefault(
        { status: "DRAFT", unitPrice: "0.02", supplierQuotedUnitPrice: "0.02", priceAgreement: null },
        "1000.00",
      ),
    ).toBe("1000.00")
  })
  it("keeps a submitted quote", () => {
    expect(
      editableUnitPriceDefault(
        { status: "SUBMITTED", unitPrice: "90", supplierQuotedUnitPrice: "90", priceAgreement: null },
        "1000.00",
      ),
    ).toBe("90")
  })
})

describe("mixed item states", () => {
  it("keeps editor open when one item is confirmed and another unanswered", () => {
    expect(
      shouldCollapseAvailabilityEditor([
        { offer: { status: "SUBMITTED" } },
        { offer: null },
      ]),
    ).toBe(false);
  });

  it("collapses only when all items answered including confirmed lines", () => {
    expect(
      shouldCollapseAvailabilityEditor([
        { offer: { status: "SUBMITTED" } },
        { offer: { status: "SUBMITTED" } },
      ]),
    ).toBe(true);
  });
});
