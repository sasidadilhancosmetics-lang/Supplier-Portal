import { expect, it } from "vitest"

import { priceChanges, type PricePoint } from "./price-changes"

const point = (price: string, day: number, source: PricePoint["source"] = "Catalogue") =>
  ({ productId: "p", source, price, at: new Date(Date.UTC(2026, 0, day)) })

it("reports only real changes, per source, newest first", () => {
  const changes = priceChanges([
    point("120", 3), point("100", 1), point("100", 2), point("90", 4, "Request reply"), point("110", 5),
  ])
  expect(changes.map((row) => [row.oldPrice, row.price])).toEqual([["120", "110"], ["100", "120"]])
})
