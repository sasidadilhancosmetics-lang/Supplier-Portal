import type { PurchaseOrderStatus } from "@/generated/prisma/client";

import { formatDateTime } from "@/lib/dates";
import { supplierPurchaseOrderStatusLabel } from "@/lib/orders/status-labels";

import type { DashboardRecentRow } from "./queries";

export type SupplierRecentOrderInput = {
  id: string;
  orderNumber: string | null;
  status: PurchaseOrderStatus;
  itemCount: number;
  createdAt: Date;
};

/**
 * Map supplier POs into dashboard Recent Orders rows.
 * Includes every status returned by the supplier order list (including DELIVERED).
 */
export function mapSupplierRecentOrderRows(
  orders: SupplierRecentOrderInput[],
): DashboardRecentRow[] {
  return orders.map((po) => ({
    id: po.id,
    title: po.orderNumber ?? po.id,
    meta: `${supplierPurchaseOrderStatusLabel(po.status)} · ${po.itemCount} item${
      po.itemCount === 1 ? "" : "s"
    } · ${formatDateTime(po.createdAt)}`,
    href: `/supplier/orders/${po.id}`,
  }));
}
