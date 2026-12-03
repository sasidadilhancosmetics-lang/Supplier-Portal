import { Badge } from "@/components/ui/badge"
import type { SupplierRequestStatus } from "@/generated/prisma/client"
import { staffSupplierRequestStatusLabel } from "@/lib/requests/status-labels"

export function SupplierRequestStatusBadge({
  status,
}: {
  status: SupplierRequestStatus | string
}) {
  const variant =
    status === "RESPONDED"
      ? "success"
      : status === "PARTIALLY_RESPONDED" || status === "NEW"
        ? "warning"
        : "secondary"

  return (
    <Badge variant={variant}>{staffSupplierRequestStatusLabel(status)}</Badge>
  )
}
