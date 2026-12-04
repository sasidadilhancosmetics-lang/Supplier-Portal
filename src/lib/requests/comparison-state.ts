/**
 * Client-safe helpers for the cross-supplier comparison view.
 * One row = one supplier's answer for one item.
 */

export type SupplierResponseState =
  | "ORDERED"
  | "OFFERED"
  | "NO_RESPONSE"
  | "NOT_AVAILABLE"
  | "EXPIRED"
  | "NOT_SELECTED"
  | "CLOSED"

export function supplierResponseState(input: {
  requestStatus: string
  offerStatus: string | null
  notSelected: boolean
  quantityOrderedActive: number
  reserveLive: boolean
}): SupplierResponseState {
  if (input.quantityOrderedActive > 0) return "ORDERED"
  if (input.notSelected) return "NOT_SELECTED"
  if (input.requestStatus === "CLOSED" || input.requestStatus === "CANCELLED") return "CLOSED"
  switch (input.offerStatus) {
    case null:
    case "DRAFT":
      return "NO_RESPONSE"
    case "NOT_AVAILABLE":
      return "NOT_AVAILABLE"
    case "SUBMITTED":
      return input.reserveLive ? "OFFERED" : "EXPIRED"
    case "EXPIRED":
      return "EXPIRED"
    default:
      return "CLOSED"
  }
}

export function supplierResponseStateLabel(state: SupplierResponseState): string {
  switch (state) {
    case "ORDERED":
      return "Ordered"
    case "OFFERED":
      return "Offered"
    case "NO_RESPONSE":
      return "No response"
    case "NOT_AVAILABLE":
      return "Not available"
    case "EXPIRED":
      return "Reserve expired"
    case "NOT_SELECTED":
      return "Not selected"
    case "CLOSED":
      return "Closed"
  }
}

/** Over/under vs what was asked: "+2 extra", "48 short", or null when exact. */
export function offerVsRequestLabel(requested: number, declared: number | null): string | null {
  if (declared === null) return null
  const diff = declared - requested
  if (diff > 0) return `+${trimQty(diff)} extra`
  if (diff < 0) return `${trimQty(-diff)} short`
  return null
}

function trimQty(value: number) {
  return Number(value.toFixed(4)).toString()
}
