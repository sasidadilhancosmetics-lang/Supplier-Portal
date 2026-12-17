import { describe, expect, it } from "vitest"

import {
  staffSupplierRequestNextAction,
  staffSupplierRequestStatusLabel,
  isAwaitingSupplierReply,
} from "./status-labels"

describe("staffSupplierRequestStatusLabel", () => {
  it("maps enums to plain company language", () => {
    expect(staffSupplierRequestStatusLabel("NEW")).toBe("Waiting")
    expect(staffSupplierRequestStatusLabel("PARTIALLY_RESPONDED")).toBe(
      "Partly responded",
    )
    expect(staffSupplierRequestStatusLabel("RESPONDED")).toBe("Responded")
    expect(staffSupplierRequestStatusLabel("CLOSED")).toBe("Closed")
    expect(staffSupplierRequestStatusLabel("CANCELLED")).toBe("Cancelled")
  })
})

describe("staffSupplierRequestNextAction", () => {
  it("emphasizes review when a response exists", () => {
    expect(staffSupplierRequestNextAction("RESPONDED").emphasize).toBe(true)
    expect(staffSupplierRequestNextAction("PARTIALLY_RESPONDED").label).toBe(
      "Review",
    )
    expect(staffSupplierRequestNextAction("NEW").emphasize).toBe(false)
  })
})

it("shows a reply due date only while a reply is owed", () => {
  expect(["NEW", "PARTIALLY_RESPONDED", "RESPONDED", "CLOSED", "CANCELLED"].filter(isAwaitingSupplierReply))
    .toEqual(["NEW", "PARTIALLY_RESPONDED"])
})
