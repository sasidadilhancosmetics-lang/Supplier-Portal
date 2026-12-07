import { expect, it } from "vitest"

import { requestReference } from "./reference"

const request = { id: "cmabc1234wxyz9876", createdAt: new Date("2026-12-06T20:00:00Z") }

it("has no ref before the supplier replies", () => {
  expect(requestReference({ ...request, respondedAt: null })).toBeNull()
})

it("keeps the same ref when the reply is updated, dated in Colombo time", () => {
  const first = requestReference({ ...request, respondedAt: new Date("2026-12-07T01:00:00Z") })
  expect(first).toBe("RQ-20261207-WXYZ9876")
  expect(requestReference({ ...request, respondedAt: new Date("2026-12-20T01:00:00Z") })).toBe(first)
})
