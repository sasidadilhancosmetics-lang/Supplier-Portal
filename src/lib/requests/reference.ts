import { PORTAL_DISPLAY_TIMEZONE } from "@/lib/dates"

// shortcut: derived from the request id, not stored, so it cannot be searched by column. Add one if staff need lookup by ref.
/** Digits shared by a request ref and its PO number, e.g. 20261207-WXYZ9876. Fixed at send time. */
export function requestDigits(request: { id: string; createdAt: Date }) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: PORTAL_DISPLAY_TIMEZONE })
    .format(request.createdAt)
    .replaceAll("-", "")
  return `${day}-${request.id.slice(-8).toUpperCase()}`
}

/** Request ref, visible from the moment the request is sent. */
export function requestReference(request: { id: string; createdAt: Date }) {
  return `REQ-${requestDigits(request)}`
}

/** PO number base for an order made from exactly one request: same digits, PO prefix. */
export function orderNumberBaseForRequest(request: { id: string; createdAt: Date }) {
  return `PO-${requestDigits(request)}`
}
