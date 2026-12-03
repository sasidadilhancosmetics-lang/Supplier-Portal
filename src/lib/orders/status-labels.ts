import type { PurchaseOrderStatus } from "@/generated/prisma/client"

/** Staff-facing purchase order status labels. */
export function staffPurchaseOrderStatusLabel(
  status: PurchaseOrderStatus | string,
): string {
  switch (status) {
    case "SENT":
      return "Awaiting confirmation"
    case "CONFIRMED":
      return "Confirmed"
    case "DRAFT":
      return "Draft"
    case "PARTIALLY_DELIVERED":
      return "Partially delivered"
    case "PARTIALLY_CANCELLED":
      return "Partially cancelled"
    case "DELIVERED":
      return "Delivered"
    case "CANCELLED":
      return "Cancelled"
    default:
      return status
  }
}

export function staffPurchaseOrderNextAction(status: string): {
  label: string
  hint: string
  emphasize: boolean
} {
  switch (status) {
    case "SENT":
      return {
        label: "Open",
        hint: "Waiting for the supplier to confirm",
        emphasize: false,
      }
    case "CONFIRMED":
      return {
        label: "Open",
        hint: "Track scheduling and receipt",
        emphasize: true,
      }
    case "PARTIALLY_DELIVERED":
      return {
        label: "Review",
        hint: "Some quantity still outstanding",
        emphasize: true,
      }
    case "PARTIALLY_CANCELLED":
      return {
        label: "Review",
        hint: "Some lines cancelled — check remaining qty",
        emphasize: true,
      }
    case "DELIVERED":
      return {
        label: "View",
        hint: "Fully delivered",
        emphasize: false,
      }
    case "CANCELLED":
      return {
        label: "View",
        hint: "Read-only",
        emphasize: false,
      }
    case "DRAFT":
      return {
        label: "Open",
        hint: "Draft order",
        emphasize: false,
      }
    default:
      return {
        label: "Open",
        hint: "Open order details",
        emphasize: false,
      }
  }
}

/** Supplier-facing purchase order status labels. */
export function supplierPurchaseOrderStatusLabel(
  status: PurchaseOrderStatus,
): string {
  switch (status) {
    case "SENT":
      return "Awaiting your confirmation"
    case "CONFIRMED":
      return "Confirmed"
    case "CANCELLED":
      return "Cancelled"
    case "PARTIALLY_CANCELLED":
      return "Partially cancelled"
    default:
      return staffPurchaseOrderStatusLabel(status)
  }
}

export function canSupplierCancelOrder(status: PurchaseOrderStatus): boolean {
  return status === "SENT" || status === "CONFIRMED"
}
