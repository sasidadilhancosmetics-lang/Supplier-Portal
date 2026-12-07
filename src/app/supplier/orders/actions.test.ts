import { beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  getOrder: vi.fn(),
  schedule: vi.fn(),
  redirect: vi.fn(),
}))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }))
vi.mock("@/lib/orders/confirm", () => ({ confirmPurchaseOrder: mocks.confirm }))
vi.mock("@/lib/orders/cancel", () => ({ cancelPurchaseOrder: vi.fn() }))
vi.mock("@/lib/deliveries/queries", () => ({ getSupplierOrderForDelivery: mocks.getOrder }))
vi.mock("@/lib/deliveries/schedule", () => ({ scheduleDelivery: mocks.schedule }))

import { confirmPurchaseOrderAction } from "./actions"

function form(deliveryDate: string) {
  const data = new FormData()
  data.set("idempotencyKey", "key")
  data.set("purchaseOrderId", "po")
  data.set("deliveryDate", deliveryDate)
  return data
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.confirm.mockResolvedValue({ purchaseOrderId: "po", orderNumber: "PO-1", confirmedAt: "now" })
  mocks.getOrder.mockResolvedValue({
    canSubmitDelivery: true,
    lines: [
      { orderItemId: "a", canSubmit: true, remainingDeliverable: "4" },
      { orderItemId: "b", canSubmit: false, remainingDeliverable: "0" },
    ],
  })
})

it("plans everything left to deliver on the chosen date", async () => {
  await confirmPurchaseOrderAction(undefined, form("2099-01-05"))
  expect(mocks.schedule).toHaveBeenCalledWith(expect.objectContaining({
    plannedDeliveryAt: "2099-01-05",
    lines: [{ orderItemId: "a", quantity: "4" }],
  }))
  expect(mocks.redirect).not.toHaveBeenCalled()
})

it("only confirms when no date is given", async () => {
  await confirmPurchaseOrderAction(undefined, form(""))
  expect(mocks.confirm).toHaveBeenCalled()
  expect(mocks.schedule).not.toHaveBeenCalled()
})

it("does not confirm with a past date", async () => {
  const result = await confirmPurchaseOrderAction(undefined, form("2000-01-01"))
  expect(result.ok).toBe(false)
  expect(mocks.confirm).not.toHaveBeenCalled()
})

it("sends the supplier to the delivery page when planning fails after confirming", async () => {
  mocks.schedule.mockRejectedValue(new Error("db"))
  await confirmPurchaseOrderAction(undefined, form("2099-01-05"))
  expect(mocks.redirect).toHaveBeenCalledWith("/supplier/orders/po/deliver?planFailed=1")
})

it("plans nothing when confirming is refused", async () => {
  mocks.confirm.mockRejectedValue(new Error("nope"))
  const result = await confirmPurchaseOrderAction(undefined, form("2099-01-05"))
  expect(result.ok).toBe(false)
  expect(mocks.schedule).not.toHaveBeenCalled()
})
