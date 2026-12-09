import { expect, it } from "vitest"

import { cleanBarcode } from "./parse-osf-xlsx"

it("drops blank and 'No Barcode' values", () => {
  expect(cleanBarcode("No Barcode")).toBeNull()
  expect(cleanBarcode("  ")).toBeNull()
  expect(cleanBarcode(" 8935006548367 ")).toBe("8935006548367")
})
