import { describe, expect, it } from "vitest"

import { skippedRequestItemIds } from "./allocate-form-data"

function form(rows: { key: string; itemId: string; qty: string }[]) {
  const data = new FormData()
  for (const row of rows) {
    data.append("allocationRowKey", row.key)
    data.append("requestItemId", row.itemId)
    data.set("quantity:" + row.key, row.qty)
  }
  return data
}

describe("skippedRequestItemIds", () => {
  it("returns items left blank or zero", () => {
    expect(
      skippedRequestItemIds(
        form([
          { key: "o1", itemId: "ri1", qty: "5" },
          { key: "o2", itemId: "ri2", qty: "" },
          { key: "o3", itemId: "ri3", qty: "0.00" },
        ]),
      ),
    ).toEqual(["ri2", "ri3"])
  })

  it("keeps an item with any ordered split-date row", () => {
    expect(
      skippedRequestItemIds(
        form([
          { key: "o1:2026-12-10", itemId: "ri1", qty: "" },
          { key: "o1:2026-12-20", itemId: "ri1", qty: "3" },
        ]),
      ),
    ).toEqual([])
  })
})
