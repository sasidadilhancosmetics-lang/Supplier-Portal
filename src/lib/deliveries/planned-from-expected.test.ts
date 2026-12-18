import { describe, expect, it } from "vitest"

import { groupLinesByPlannedDay } from "./planned-from-expected"

describe("groupLinesByPlannedDay", () => {
  it("groups by day and clamps past dates to today", () => {
    const groups = groupLinesByPlannedDay(
      [
        { id: "a", expectedAt: "2026-12-23" },
        { id: "b", expectedAt: "2026-12-23" },
        { id: "c", expectedAt: "2026-12-01" },
      ],
      "2026-12-18",
    )
    expect([...groups!.keys()].sort()).toEqual(["2026-12-18", "2026-12-23"])
    expect(groups!.get("2026-12-23")).toHaveLength(2)
  })

  it("returns null when any line has no date", () => {
    expect(groupLinesByPlannedDay([{ expectedAt: "2026-12-23" }, { expectedAt: null }], "2026-12-18")).toBeNull()
  })
})
