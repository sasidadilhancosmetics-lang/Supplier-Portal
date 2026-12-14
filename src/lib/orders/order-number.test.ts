import { expect, it, vi } from "vitest"

import { createPurchaseOrderWithUniqueNumber } from "./order-number"

function fakeTx(existing: string[]) {
  return {
    purchaseOrder: {
      findMany: vi.fn().mockResolvedValue(existing.map((orderNumber) => ({ orderNumber }))),
      create: vi.fn(async ({ data }) => ({ id: data.id, orderNumber: data.orderNumber })),
    },
  } as never
}

const data = { id: "po1", companyId: "c1", supplierId: "s1", status: "SENT" } as const
const base = "PO-20261207-WXYZ9876"

it("uses the request digits for the first PO", async () => {
  const po = await createPurchaseOrderWithUniqueNumber(fakeTx([]), data, 5, base)
  expect(po.orderNumber).toBe(base)
})

it("numbers later POs from the same request -2, -3", async () => {
  expect((await createPurchaseOrderWithUniqueNumber(fakeTx([base]), data, 5, base)).orderNumber).toBe(`${base}-2`)
  expect((await createPurchaseOrderWithUniqueNumber(fakeTx([base, `${base}-2`]), data, 5, base)).orderNumber).toBe(`${base}-3`)
})

it("falls back to a random number without a single source request", async () => {
  const po = await createPurchaseOrderWithUniqueNumber(fakeTx([]), data, 5, null)
  expect(po.orderNumber).toMatch(/^PO-\d{8}-[0-9A-F]{8}$/)
})
