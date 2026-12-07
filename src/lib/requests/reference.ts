import { PORTAL_DISPLAY_TIMEZONE } from "@/lib/dates"

// shortcut: derived from the request id, not stored, so it cannot be searched. Add a column if staff need lookup by ref.
/** Request order ref, issued once the supplier has replied. Stable across later updates. */
export function requestReference(request: { id: string; createdAt: Date; respondedAt: Date | null }) {
  if (!request.respondedAt) return null
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: PORTAL_DISPLAY_TIMEZONE })
    .format(request.createdAt)
    .replaceAll("-", "")
  return `RQ-${day}-${request.id.slice(-8).toUpperCase()}`
}
