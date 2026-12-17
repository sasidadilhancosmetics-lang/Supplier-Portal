/** Company-facing supplier request labels — never show raw enums in UI. */

export function staffSupplierRequestStatusLabel(status: string): string {
  switch (status) {
    case "NEW":
      return "Waiting"
    case "PARTIALLY_RESPONDED":
      return "Partly responded"
    case "RESPONDED":
      return "Responded"
    case "CLOSED":
      return "Closed"
    case "CANCELLED":
      return "Cancelled"
    default:
      return status
  }
}

export function staffSupplierRequestNextAction(status: string): {
  label: string
  hint: string
  emphasize: boolean
} {
  switch (status) {
    case "RESPONDED":
      return {
        label: "Review",
        hint: "Allocate from lines with an active reserve",
        emphasize: true,
      }
    case "PARTIALLY_RESPONDED":
      return {
        label: "Review",
        hint: "Some lines answered — check availability",
        emphasize: true,
      }
    case "NEW":
      return {
        label: "Open",
        hint: "Waiting for the supplier reply",
        emphasize: false,
      }
    case "CLOSED":
    case "CANCELLED":
      return {
        label: "View",
        hint: "Read-only",
        emphasize: false,
      }
    default:
      return {
        label: "Open",
        hint: "Open request details",
        emphasize: false,
      }
  }
}

/** "Reply due" only makes sense while the supplier still owes an answer. */
export function isAwaitingSupplierReply(status: string): boolean {
  return status === "NEW" || status === "PARTIALLY_RESPONDED"
}
