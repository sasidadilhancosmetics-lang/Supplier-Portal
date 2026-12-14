import "server-only";

import { prisma } from "@/lib/db";
import {
  onOrderQuantity,
  summarizeOpenRequestsByProduct,
  type OsfBoardOpenRequestInfo,
} from "@/lib/osf-board/open-requests-summary";
import { ACTIVE_REQUEST_STATUSES } from "@/lib/requests/distribute-core";

export type { OsfBoardOpenRequestInfo };

function openRequestItemWhere(companyId: string, supplierId?: string) {
  return {
    companyId,
    supplierRequest: {
      companyId,
      ...(supplierId ? { supplierId } : {}),
      status: { in: [...ACTIVE_REQUEST_STATUSES] },
    },
    // A line stops being "open" once ordered, or once the offer is declined/closed.
    OR: [
      { availabilityOffer: { is: null } },
      {
        availabilityOffer: {
          is: {
            status: { notIn: ["NOT_AVAILABLE" as const, "CANCELLED" as const] },
            orderItems: { none: {} },
          },
        },
      },
    ],
  };
}

export async function listOpenRequestProductIds(companyId: string, supplierId: string) {
  const rows = await prisma.requestItem.findMany({
    where: openRequestItemWhere(companyId, supplierId),
    select: { productId: true },
    distinct: ["productId"],
  });
  return rows.map((row) => row.productId);
}

/** Suppliers with at least one active request, for the board's supplier filter. */
export function listSuppliersWithOpenRequests(companyId: string) {
  return prisma.supplier.findMany({
    where: { companyId, supplierRequests: { some: { companyId, status: { in: [...ACTIVE_REQUEST_STATUSES] } } } },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function loadOpenRequestInfoByProduct(
  companyId: string,
  productIds: readonly string[],
): Promise<Map<string, OsfBoardOpenRequestInfo>> {
  const ids = [...new Set(productIds.map((id) => id.trim()).filter(Boolean))];
  if (!ids.length) return new Map();

  const rows = await prisma.requestItem.findMany({
    where: { ...openRequestItemWhere(companyId), productId: { in: ids } },
    select: {
      productId: true,
      supplierRequestId: true,
      quantityRequested: true,
      supplierRequest: {
        select: { status: true, sentAt: true, createdAt: true },
      },
    },
  });

  return summarizeOpenRequestsByProduct(
    rows.map((row) => ({
      productId: row.productId,
      supplierRequestId: row.supplierRequestId,
      status: row.supplierRequest.status,
      sentAt: row.supplierRequest.sentAt,
      createdAt: row.supplierRequest.createdAt,
      quantityRequested: row.quantityRequested,
    })),
  );
}

export async function attachOpenRequestsToBoardItems<
  T extends { productId: string | null; sourceUpdatedAt: string },
>(
  companyId: string,
  items: readonly T[],
): Promise<Array<T & { openRequest: OsfBoardOpenRequestInfo | null; onOrderQty: string }>> {
  const productIds = items
    .map((item) => item.productId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  const [map, orderLines] = await Promise.all([
    loadOpenRequestInfoByProduct(companyId, productIds),
    productIds.length
      ? prisma.orderItem.findMany({
          where: { companyId, productId: { in: productIds } },
          select: {
            productId: true,
            quantityOrdered: true,
            quantityCancelled: true,
            deliveryItems: {
              where: { delivery: { status: "VERIFIED" } },
              select: { quantityDelivered: true, delivery: { select: { verifiedAt: true } } },
            },
          },
        })
      : [],
  ]);
  return items.map((item) => ({
    ...item,
    openRequest: item.productId ? map.get(item.productId) ?? null : null,
    onOrderQty: String(
      onOrderQuantity(
        orderLines.filter((line) => line.productId === item.productId),
        new Date(item.sourceUpdatedAt),
      ),
    ),
  }));
}
