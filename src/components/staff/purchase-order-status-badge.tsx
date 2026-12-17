import { Badge } from "@/components/ui/badge"
import type { PurchaseOrderStatus } from "@/generated/prisma/client"
import { staffPurchaseOrderStatusLabel } from "@/lib/orders/status-labels"

export function PurchaseOrderStatusBadge({
  status,
}: {
  status: PurchaseOrderStatus | string
}) {
  const variant =
    status === "CONFIRMED" || status === "DELIVERED"
      ? "success"
      : status === "SENT" ||
          status === "PARTIALLY_DELIVERED"
        ? "warning"
        : status === "CANCELLED" || status === "PARTIALLY_CANCELLED"
          ? "destructive"
          : "outline"

  return (
    <Badge variant={variant}>{staffPurchaseOrderStatusLabel(status as PurchaseOrderStatus)}</Badge>
  )
}
