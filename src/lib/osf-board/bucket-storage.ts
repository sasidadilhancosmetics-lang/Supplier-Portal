export const OSF_BOARD_BUCKET_MAX_ITEMS = 100;
export const OSF_BOARD_BUCKET_MAX_ALLOCATIONS = 100;

export type OsfBoardBucketLine = {
  supplierId: string;
  supplierName: string;
  quantity: string;
  unitPrice: string | null;
  pricedAt: string | null;
};

export type OsfBoardBucketOpenRequest = {
  count: number;
  latestStatus: string;
  requestedQty?: string;
};

export type OsfBoardBucketItem = {
  workingItemId: string;
  sku: string;
  name: string;
  brandName: string;
  reorderQty: string;
  productId: string | null;
  /** Optional display fields captured from the board card for the bucket layout. */
  photo?: string | null;
  rop?: string | null;
  stockOnHand?: string | null;
  priorityLabel?: string | null;
  /** Live display only — refreshed from the server; not required in localStorage. */
  openRequest?: OsfBoardBucketOpenRequest | null;
  onOrderQty?: string;
  lines: OsfBoardBucketLine[];
};

const STORAGE_PREFIX = "osf-board-bucket:v2:";

export function osfBoardBucketStorageKey(companyId: string): string {
  const scoped = companyId.trim() || "default";
  return `${STORAGE_PREFIX}${scoped}`;
}

function normalizeBucketLine(value: unknown): OsfBoardBucketLine | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.supplierId !== "string" ||
    !row.supplierId ||
    typeof row.supplierName !== "string" ||
    typeof row.quantity !== "string"
  ) {
    return null;
  }
  // Treat missing/undefined price fields as null so supplier+qty still persist.
  return {
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    quantity: row.quantity,
    unitPrice: typeof row.unitPrice === "string" ? row.unitPrice : null,
    pricedAt: typeof row.pricedAt === "string" ? row.pricedAt : null,
  };
}

function isBucketItem(value: unknown): value is OsfBoardBucketItem {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  const lines = Array.isArray(row.lines)
    ? row.lines.map(normalizeBucketLine).filter((line): line is OsfBoardBucketLine => Boolean(line))
    : [];
  return (
    typeof row.workingItemId === "string" &&
    row.workingItemId.length > 0 &&
    typeof row.sku === "string" &&
    typeof row.name === "string" &&
    typeof row.brandName === "string" &&
    typeof row.reorderQty === "string" &&
    (row.productId === null || typeof row.productId === "string") &&
    Array.isArray(lines)
  );
}

function normalizeItem(entry: unknown): OsfBoardBucketItem | null {
  if (!entry || typeof entry !== "object") return null;
  const row = entry as Record<string, unknown>;
  if (
    typeof row.workingItemId !== "string" ||
    !row.workingItemId ||
    typeof row.sku !== "string" ||
    typeof row.name !== "string" ||
    typeof row.brandName !== "string" ||
    typeof row.reorderQty !== "string" ||
    !(row.productId === null || typeof row.productId === "string")
  ) {
    return null;
  }
  const lines = Array.isArray(row.lines)
    ? row.lines.map(normalizeBucketLine).filter((line): line is OsfBoardBucketLine => Boolean(line))
    : [];
  return {
    workingItemId: row.workingItemId,
    sku: row.sku,
    name: row.name,
    brandName: row.brandName,
    reorderQty: row.reorderQty,
    productId: row.productId,
    photo: optionalStringOrNull(row.photo),
    rop: optionalStringOrNull(row.rop),
    stockOnHand: optionalStringOrNull(row.stockOnHand),
    priorityLabel: optionalStringOrNull(row.priorityLabel),
    lines,
  };
}

function optionalStringOrNull(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "string") return value;
  return undefined;
}

/** Parse stored JSON into a de-duplicated bucket list (latest wins by workingItemId). */
export function parseOsfBoardBucket(raw: string | null | undefined): OsfBoardBucketItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byId = new Map<string, OsfBoardBucketItem>();
    for (const entry of parsed) {
      const item = normalizeItem(entry);
      if (!item) continue;
      byId.set(item.workingItemId, item);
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
    if (!isBucketItem(item) && !normalizeItem(item)) continue;
    const normalized = normalizeItem(item);
    if (!normalized) continue;
    byId.set(normalized.workingItemId, normalized);
    if (byId.size >= OSF_BOARD_BUCKET_MAX_ITEMS) break;
  }
  return JSON.stringify([...byId.values()]);
}

export function readOsfBoardBucket(companyId: string): OsfBoardBucketItem[] {
  if (typeof window === "undefined") return [];
  try {
    const key = osfBoardBucketStorageKey(companyId);
    const current = window.localStorage.getItem(key);
    if (current) return parseOsfBoardBucket(current);
    // Migrate v1 rows (no lines) once.
    const legacy = window.localStorage.getItem(`osf-board-bucket:v1:${companyId.trim() || "default"}`);
    if (!legacy) return [];
    const migrated = parseOsfBoardBucket(legacy);
    writeOsfBoardBucket(companyId, migrated);
    return migrated;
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
    window.localStorage.removeItem(`osf-board-bucket:v1:${companyId.trim() || "default"}`);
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
    const prev = byId.get(item.workingItemId);
    if (prev) {
      const lineBySupplier = new Map(prev.lines.map((line) => [line.supplierId, line]));
      for (const line of item.lines) {
        lineBySupplier.set(line.supplierId, line);
      }
      byId.set(item.workingItemId, {
        ...item,
        lines: [...lineBySupplier.values()],
      });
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
