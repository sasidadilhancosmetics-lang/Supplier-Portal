import "server-only";

import { prisma } from "@/lib/db";
import {
  summarizeOpenRequestsByProduct,
  type OsfBoardOpenRequestInfo,
} from "@/lib/osf-board/open-requests-summary";
import { ACTIVE_REQUEST_STATUSES } from "@/lib/requests/distribute-core";

export type { OsfBoardOpenRequestInfo };

export async function loadOpenRequestInfoByProduct(
  companyId: string,
  productIds: readonly string[],
): Promise<Map<string, OsfBoardOpenRequestInfo>> {
  const ids = [...new Set(productIds.map((id) => id.trim()).filter(Boolean))];
  if (!ids.length) return new Map();

  const rows = await prisma.requestItem.findMany({
    where: {
      companyId,
      productId: { in: ids },
      supplierRequest: {
        companyId,
        status: { in: [...ACTIVE_REQUEST_STATUSES] },
      },
    },
    select: {
      productId: true,
      supplierRequestId: true,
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
    })),
  );
}

export async function attachOpenRequestsToBoardItems<
  T extends { productId: string | null },
>(
  companyId: string,
  items: readonly T[],
): Promise<Array<T & { openRequest: OsfBoardOpenRequestInfo | null }>> {
  const map = await loadOpenRequestInfoByProduct(
    companyId,
    items
      .map((item) => item.productId)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  return items.map((item) => ({
    ...item,
    openRequest: item.productId ? map.get(item.productId) ?? null : null,
  }));
}
