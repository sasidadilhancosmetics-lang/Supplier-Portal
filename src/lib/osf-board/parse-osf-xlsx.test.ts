import { expect, it } from "vitest"

import { cleanBarcode } from "./parse-osf-xlsx"

it("drops blank and 'No Barcode' values", () => {
  expect(cleanBarcode("No Barcode")).toBeNull()
  expect(cleanBarcode("  ")).toBeNull()
  expect(cleanBarcode(" 8935006548367 ")).toBe("8935006548367")
})

import { readFileSync } from "node:fs"
import path from "node:path"

import { parseOsfXlsxBuffer } from "./parse-osf-xlsx"

it("parses the Main and Info sheets", async () => {
  const buffer = readFileSync(path.join(__dirname, "__fixtures__/osf-sample.xlsx"))
  const result = await parseOsfXlsxBuffer(buffer)
  expect(result.asOfDate).toBe("2026-12-17")
  expect(result.skippedNonPositiveQty).toBe(1)
  expect(result.skippedEmptySku).toBe(1)
  expect(result.rows).toHaveLength(1)
  expect(result.rows[0]).toMatchObject({
    sku: "AX1",
    reorderQty: "47",
    stockOnHand: "5",
    barcode: null,
    imageUrl: "https://x/y.png",
  })
})
