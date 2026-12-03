import { describe, expect, it } from "vitest"

import {
  staffPurchaseOrderNextAction,
  staffPurchaseOrderStatusLabel,
} from "./status-labels"

describe("staffPurchaseOrderStatusLabel", () => {
  it("uses plain company language", () => {
    expect(staffPurchaseOrderStatusLabel("SENT")).toBe("Awaiting confirmation")
    expect(staffPurchaseOrderStatusLabel("CONFIRMED")).toBe("Confirmed")
    expect(staffPurchaseOrderStatusLabel("PARTIALLY_DELIVERED")).toBe(
      "Partially delivered",
    )
  })
})

describe("staffPurchaseOrderNextAction", () => {
  it("emphasizes active fulfillment states", () => {
    expect(staffPurchaseOrderNextAction("CONFIRMED").emphasize).toBe(true)
    expect(staffPurchaseOrderNextAction("PARTIALLY_DELIVERED").label).toBe(
      "Review",
    )
    expect(staffPurchaseOrderNextAction("SENT").emphasize).toBe(false)
  })
})
