import { describe, expect, it } from "vitest"

import { isSupplierLinkedToCosmo } from "./cosmo-link"

describe("isSupplierLinkedToCosmo", () => {
  it("requires a non-blank externalId", () => {
    expect(isSupplierLinkedToCosmo({ externalId: null })).toBe(false)
    expect(isSupplierLinkedToCosmo({ externalId: "" })).toBe(false)
    expect(isSupplierLinkedToCosmo({ externalId: "  " })).toBe(false)
    expect(isSupplierLinkedToCosmo({ externalId: "cosmo_sup_1" })).toBe(true)
  })
})
