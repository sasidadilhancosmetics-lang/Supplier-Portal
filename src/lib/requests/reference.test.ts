import { expect, it } from "vitest"

import { orderNumberBaseForRequest, requestReference } from "./reference"

const request = { id: "cmabc1234wxyz9876", createdAt: new Date("2026-12-06T20:00:00Z") }

it("has a ref from the moment the request is sent, dated in Colombo time", () => {
  expect(requestReference(request)).toBe("REQ-20261207-WXYZ9876")
})

it("gives the PO the same digits as the request", () => {
  expect(orderNumberBaseForRequest(request)).toBe("PO-20261207-WXYZ9876")
})
