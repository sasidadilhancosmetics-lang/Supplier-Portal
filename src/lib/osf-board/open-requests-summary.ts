export type OsfBoardOpenRequestInfo = {
  count: number;
  latestStatus: string;
  /** Total asked on requests that are still waiting (no order yet). */
  requestedQty?: string;
};

type OnOrderLine = {
  quantityOrdered: { toString(): string };
  quantityCancelled: { toString(): string };
  deliveryItems: readonly {
    quantityDelivered: { toString(): string };
    delivery: { verifiedAt: Date | null };
  }[];
};

/**
 * Ordered quantity that the OSF stock figure does not include yet. Receipts
 * verified after the last OSF push still count, so nothing is ordered twice
 * while ERP catches up.
 * shortcut: assumes ERP has the stock by the next push after verification.
 */
export function onOrderQuantity(lines: readonly OnOrderLine[], stockAsOf: Date): number {
  return lines.reduce((total, line) => {
    const inStock = line.deliveryItems.reduce(
      (sum, { quantityDelivered, delivery }) =>
        delivery.verifiedAt && delivery.verifiedAt <= stockAsOf
          ? sum + Number(quantityDelivered.toString())
          : sum,
      0,
    );
    const open =
      Number(line.quantityOrdered.toString()) - Number(line.quantityCancelled.toString()) - inStock;
    return total + Math.max(0, open);
  }, 0);
}

export function osfOpenRequestBadgeLabel(
  openRequest: OsfBoardOpenRequestInfo | null | undefined,
): string | null {
  if (!openRequest || openRequest.count < 1) return null;
  return openRequest.count === 1
    ? "Request open"
    : `${openRequest.count} open requests`;
}

/** Reorder qty still to be ordered; "" when it is all on order, so nothing gets pre-filled. */
export function leftToOrderQty(reorderQty: string, onOrderQty?: string): string {
  const left = Number(reorderQty) - Number(onOrderQty ?? 0)
  return left > 0 ? String(left) : ""
}

type OpenRequestRow = {
  productId: string;
  supplierRequestId: string;
  status: string;
  sentAt: Date | null;
  createdAt: Date;
  quantityRequested?: { toString(): string };
};

/** Pure mapper — distinct open requests per product; latest status by sentAt/createdAt. */
export function summarizeOpenRequestsByProduct(
  rows: readonly OpenRequestRow[],
): Map<string, OsfBoardOpenRequestInfo> {
  const byProduct = new Map<
    string,
    Map<string, { status: string; at: number }>
  >();

  const requested = new Map<string, number>();

  for (const row of rows) {
    if (!row.productId || !row.supplierRequestId) continue;
    requested.set(
      row.productId,
      (requested.get(row.productId) ?? 0) + Number(row.quantityRequested?.toString() ?? 0),
    );
    let requests = byProduct.get(row.productId);
    if (!requests) {
      requests = new Map();
      byProduct.set(row.productId, requests);
    }
    const at = (row.sentAt ?? row.createdAt).getTime();
    const prev = requests.get(row.supplierRequestId);
    if (!prev || at >= prev.at) {
      requests.set(row.supplierRequestId, { status: row.status, at });
    }
  }

  const result = new Map<string, OsfBoardOpenRequestInfo>();
  for (const [productId, requests] of byProduct) {
    if (!requests.size) continue;
    let latestStatus = "NEW";
    let latestAt = -1;
    for (const entry of requests.values()) {
      if (entry.at >= latestAt) {
        latestAt = entry.at;
        latestStatus = entry.status;
      }
    }
    const qty = requested.get(productId) ?? 0;
    result.set(productId, {
      count: requests.size,
      latestStatus,
      ...(qty > 0 ? { requestedQty: String(qty) } : {}),
    });
  }
  return result;
}
