import { describe, expect, it } from "vitest"

import { offerVsRequestLabel, supplierResponseState } from "./comparison-state"

const base = {
  requestStatus: "RESPONDED",
  offerStatus: "SUBMITTED" as string | null,
  notSelected: false,
  quantityOrderedActive: 0,
  reserveLive: true,
}

describe("supplierResponseState", () => {
  it("treats a missing or draft offer as no response", () => {
    expect(supplierResponseState({ ...base, offerStatus: null, requestStatus: "NEW" })).toBe("NO_RESPONSE")
    expect(supplierResponseState({ ...base, offerStatus: "DRAFT" })).toBe("NO_RESPONSE")
  })

  it("distinguishes live offers from lapsed reserves", () => {
    expect(supplierResponseState(base)).toBe("OFFERED")
    expect(supplierResponseState({ ...base, reserveLive: false })).toBe("EXPIRED")
  })

  it("ordered wins over every other state", () => {
    expect(supplierResponseState({ ...base, quantityOrderedActive: 5, requestStatus: "CLOSED" })).toBe("ORDERED")
  })

  it("shows company closures", () => {
    expect(supplierResponseState({ ...base, offerStatus: "CANCELLED", notSelected: true })).toBe("NOT_SELECTED")
    expect(supplierResponseState({ ...base, offerStatus: null, requestStatus: "CLOSED" })).toBe("CLOSED")
  })
})

describe("offerVsRequestLabel", () => {
  it("labels extra and short quantities", () => {
    expect(offerVsRequestLabel(8, 10)).toBe("+2 extra")
    expect(offerVsRequestLabel(58, 10)).toBe("48 short")
    expect(offerVsRequestLabel(8, 8)).toBeNull()
    expect(offerVsRequestLabel(8, null)).toBeNull()
  })
})
