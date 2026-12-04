export type OsfBoardOpenRequestInfo = {
  count: number;
  latestStatus: string;
};

export function osfOpenRequestBadgeLabel(
  openRequest: OsfBoardOpenRequestInfo | null | undefined,
): string | null {
  if (!openRequest || openRequest.count < 1) return null;
  return openRequest.count === 1
    ? "Request open"
    : `${openRequest.count} open requests`;
}

type OpenRequestRow = {
  productId: string;
  supplierRequestId: string;
  status: string;
  sentAt: Date | null;
  createdAt: Date;
};

/** Pure mapper — distinct open requests per product; latest status by sentAt/createdAt. */
export function summarizeOpenRequestsByProduct(
  rows: readonly OpenRequestRow[],
): Map<string, OsfBoardOpenRequestInfo> {
  const byProduct = new Map<
    string,
    Map<string, { status: string; at: number }>
  >();

  for (const row of rows) {
    if (!row.productId || !row.supplierRequestId) continue;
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
    result.set(productId, { count: requests.size, latestStatus });
  }
  return result;
}
