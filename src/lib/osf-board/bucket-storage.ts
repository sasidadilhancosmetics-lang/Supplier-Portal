export const OSF_BOARD_BUCKET_MAX_ITEMS = 100;
export const OSF_BOARD_BUCKET_MAX_ALLOCATIONS = 100;

export type OsfBoardBucketItem = {
  workingItemId: string;
  sku: string;
  name: string;
  brandName: string;
  reorderQty: string;
  productId: string | null;
};

const STORAGE_PREFIX = "osf-board-bucket:v1:";

export function osfBoardBucketStorageKey(companyId: string): string {
  const scoped = companyId.trim() || "default";
  return `${STORAGE_PREFIX}${scoped}`;
}

function isBucketItem(value: unknown): value is OsfBoardBucketItem {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.workingItemId === "string" &&
    row.workingItemId.length > 0 &&
    typeof row.sku === "string" &&
    typeof row.name === "string" &&
    typeof row.brandName === "string" &&
    typeof row.reorderQty === "string" &&
    (row.productId === null || typeof row.productId === "string")
  );
}

/** Parse stored JSON into a de-duplicated bucket list (latest wins by workingItemId). */
export function parseOsfBoardBucket(raw: string | null | undefined): OsfBoardBucketItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byId = new Map<string, OsfBoardBucketItem>();
    for (const entry of parsed) {
      if (!isBucketItem(entry)) continue;
      byId.set(entry.workingItemId, {
        workingItemId: entry.workingItemId,
        sku: entry.sku,
        name: entry.name,
        brandName: entry.brandName,
        reorderQty: entry.reorderQty,
        productId: entry.productId,
      });
      if (byId.size >= OSF_BOARD_BUCKET_MAX_ITEMS) break;
    }
    return [...byId.values()];
  } catch {
    return [];
  }
}

export function serializeOsfBoardBucket(items: OsfBoardBucketItem[]): string {
  const byId = new Map<string, OsfBoardBucketItem>();
  for (const item of items) {
    if (!isBucketItem(item)) continue;
    byId.set(item.workingItemId, item);
    if (byId.size >= OSF_BOARD_BUCKET_MAX_ITEMS) break;
  }
  return JSON.stringify([...byId.values()]);
}

export function readOsfBoardBucket(companyId: string): OsfBoardBucketItem[] {
  if (typeof window === "undefined") return [];
  try {
    return parseOsfBoardBucket(window.localStorage.getItem(osfBoardBucketStorageKey(companyId)));
  } catch {
    return [];
  }
}

export function writeOsfBoardBucket(companyId: string, items: OsfBoardBucketItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      osfBoardBucketStorageKey(companyId),
      serializeOsfBoardBucket(items),
    );
  } catch {
    // Quota / private mode — keep in-memory state only.
  }
}

export function clearOsfBoardBucket(companyId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(osfBoardBucketStorageKey(companyId));
  } catch {
    // ignore
  }
}

export function mergeOsfBoardBucketItems(
  existing: OsfBoardBucketItem[],
  incoming: OsfBoardBucketItem[],
): { items: OsfBoardBucketItem[]; added: number; skipped: number } {
  const byId = new Map(existing.map((item) => [item.workingItemId, item]));
  let added = 0;
  let skipped = 0;
  for (const item of incoming) {
    if (byId.has(item.workingItemId)) {
      byId.set(item.workingItemId, item);
      continue;
    }
    if (byId.size >= OSF_BOARD_BUCKET_MAX_ITEMS) {
      skipped += 1;
      continue;
    }
    byId.set(item.workingItemId, item);
    added += 1;
  }
  return { items: [...byId.values()], added, skipped };
}
