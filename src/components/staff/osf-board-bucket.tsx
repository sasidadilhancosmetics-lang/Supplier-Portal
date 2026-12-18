"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import {
  loadOsfBoardBucketDetailsAction,
  loadRecentSuppliersAction,
  sendOsfBoardBulkAllocationAction,
  type OsfBoardBucketDisplayRow,
  type RecentSupplierRow,
} from "@/app/staff/osf/actions";
import { OsfSupplierQtyDialog } from "@/components/staff/osf-supplier-qty-dialog";
import { OsfOrderProgress } from "@/components/staff/osf-order-progress";
import { ProductPhoto } from "@/components/staff/product-photo";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  clearOsfBoardBucket,
  mergeOsfBoardBucketItems,
  osfBoardBucketStorageKey,
  OSF_BOARD_BUCKET_MAX_ALLOCATIONS,
  OSF_BOARD_BUCKET_MAX_ITEMS,
  parseOsfBoardBucket,
  readOsfBoardBucket,
  writeOsfBoardBucket,
  type OsfBoardBucketItem,
  type OsfBoardBucketLine,
} from "@/lib/osf-board/bucket-storage";
import { leftToOrderQty, osfOpenRequestBadgeLabel } from "@/lib/osf-board/open-requests-summary";
import { cn } from "@/lib/utils";

const BUCKET_HREF = "/staff/osf/bucket";

type ItemSupplierState = {
  suppliers: RecentSupplierRow[] | null;
  loading: boolean;
  error: string | null;
  listOpen: boolean;
};

type BucketContextValue = {
  companyId: string;
  bucket: OsfBoardBucketItem[];
  hydrated: boolean;
  addItemToBucket: (item: OsfBoardBucketItem) => { ok: boolean; reason?: string };
  isInBucket: (workingItemId: string) => boolean;
  updateItemLines: (workingItemId: string, lines: OsfBoardBucketLine[]) => void;
  enrichBucketDisplay: (rows: OsfBoardBucketDisplayRow[]) => void;
  removeFromBucket: (workingItemId: string) => void;
  clearBucket: () => void;
};

const BucketContext = createContext<BucketContextValue | null>(null);

export function useOsfBoardBucket(): BucketContextValue {
  const value = useContext(BucketContext);
  if (!value) {
    throw new Error("OSF board bucket components require OsfBoardBucketProvider.");
  }
  return value;
}

function BucketIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 7h15l-1.5 9h-12z" />
      <path d="M6 7 5 3H2" />
      <circle cx="9" cy="20" r="1" />
      <circle cx="18" cy="20" r="1" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      className={cn("size-4 shrink-0 transition-transform duration-150", open && "rotate-180")}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function OsfBoardBucketProvider({
  companyId,
  children,
  showFab = false,
}: {
  companyId: string;
  children: ReactNode;
  showFab?: boolean;
}) {
  const [bucket, setBucket] = useState<OsfBoardBucketItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [bucketCompanyId, setBucketCompanyId] = useState(companyId);
  const bucketRef = useRef<OsfBoardBucketItem[]>([]);

  // Reload from localStorage when company changes (adjust while rendering).
  if (companyId !== bucketCompanyId) {
    setBucketCompanyId(companyId);
    setBucket([]);
    setHydrated(false);
  }

  const commitBucket = useCallback(
    (next: OsfBoardBucketItem[]) => {
      bucketRef.current = next;
      writeOsfBoardBucket(companyId, next);
      setBucket(next);
    },
    [companyId],
  );

  useEffect(() => {
    if (hydrated) return;
    // Drop the previous company's items before reloading (refs can't be
    // written during render, so the reset lives here).
    bucketRef.current = [];
    const frame = requestAnimationFrame(() => {
      const loaded = readOsfBoardBucket(companyId);
      bucketRef.current = loaded;
      setBucket(loaded);
      setHydrated(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [companyId, hydrated]);

  // Other tabs / windows can clear or edit the same company bucket.
  useEffect(() => {
    const key = osfBoardBucketStorageKey(companyId);
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== key) return;
      const next = parseOsfBoardBucket(event.newValue);
      bucketRef.current = next;
      setBucket(next);
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [companyId]);

  const addItemToBucket = useCallback(
    (item: OsfBoardBucketItem) => {
      const prev = bucketRef.current;
      const exists = prev.some((row) => row.workingItemId === item.workingItemId);
      if (!exists && prev.length >= OSF_BOARD_BUCKET_MAX_ITEMS) {
        return { ok: false, reason: `Bucket is full (max ${OSF_BOARD_BUCKET_MAX_ITEMS}).` };
      }
      const merged = mergeOsfBoardBucketItems(prev, [item]);
      commitBucket(merged.items);
      return { ok: true };
    },
    [commitBucket],
  );

  const isInBucket = useCallback(
    (workingItemId: string) => bucket.some((item) => item.workingItemId === workingItemId),
    [bucket],
  );

  const updateItemLines = useCallback(
    (workingItemId: string, lines: OsfBoardBucketLine[]) => {
      commitBucket(
        bucketRef.current.map((item) =>
          item.workingItemId === workingItemId ? { ...item, lines } : item,
        ),
      );
    },
    [commitBucket],
  );

  const enrichBucketDisplay = useCallback(
    (rows: OsfBoardBucketDisplayRow[]) => {
      if (!rows.length) return;
      const byId = new Map(rows.map((row) => [row.workingItemId, row]));
      commitBucket(
        bucketRef.current.map((item) => {
          const row = byId.get(item.workingItemId);
          if (!row) return item;
          return {
            ...item,
            sku: row.sku || item.sku,
            name: row.name || item.name,
            brandName: row.brandName || item.brandName,
            reorderQty: row.reorderQty || item.reorderQty,
            productId: row.productId ?? item.productId,
            photo: row.photo,
            rop: row.rop,
            stockOnHand: row.stockOnHand,
            priorityLabel: row.priorityLabel,
            openRequest: row.openRequest,
            onOrderQty: row.onOrderQty,
          };
        }),
      );
    },
    [commitBucket],
  );

  const removeFromBucket = useCallback(
    (workingItemId: string) => {
      commitBucket(bucketRef.current.filter((item) => item.workingItemId !== workingItemId));
    },
    [commitBucket],
  );

  const clearBucket = useCallback(() => {
    bucketRef.current = [];
    clearOsfBoardBucket(companyId);
    setBucket([]);
  }, [companyId]);

  const value = useMemo<BucketContextValue>(
    () => ({
      companyId,
      bucket,
      hydrated,
      addItemToBucket,
      isInBucket,
      updateItemLines,
      enrichBucketDisplay,
      removeFromBucket,
      clearBucket,
    }),
    [
      companyId,
      bucket,
      hydrated,
      addItemToBucket,
      isInBucket,
      updateItemLines,
      enrichBucketDisplay,
      removeFromBucket,
      clearBucket,
    ],
  );

  return (
    <BucketContext.Provider value={value}>
      {children}
      {showFab ? <OsfBoardBucketFab /> : null}
    </BucketContext.Provider>
  );
}

function OsfBoardBucketFab() {
  const pathname = usePathname();
  const { bucket, hydrated } = useOsfBoardBucket();
  if (!hydrated || !bucket.length) return null;
  if (pathname?.startsWith(BUCKET_HREF)) return null;

  return (
    <Link
      href={BUCKET_HREF}
      className="fixed end-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 inline-flex size-14 items-center justify-center rounded-full border border-primary bg-primary text-primary-foreground shadow-lg transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:end-6 sm:size-16"
      aria-label={`Open request bucket, ${bucket.length} item${bucket.length === 1 ? "" : "s"}`}
    >
      <BucketIcon className="size-7 sm:size-8" />
      <span className="absolute -end-1 -top-1 inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-foreground px-1.5 text-xs font-bold text-background tabular-nums">
        {bucket.length}
      </span>
    </Link>
  );
}

function emptySupplierState(): ItemSupplierState {
  return { suppliers: null, loading: false, error: null, listOpen: false };
}

function SupplierDropdownPanel({
  suppliers,
  loading,
  emptyMessage,
  disabled,
  onPick,
}: {
  suppliers: RecentSupplierRow[] | null;
  loading: boolean;
  emptyMessage: string;
  disabled?: boolean;
  onPick: (supplier: RecentSupplierRow) => void;
}) {
  if (loading || suppliers === null) {
    return (
      <p className="px-3 py-3 text-sm text-muted-foreground">Loading suppliers…</p>
    );
  }
  if (!suppliers.length) {
    return (
      <p className="px-3 py-3 text-sm text-muted-foreground" role="status">
        {emptyMessage}
      </p>
    );
  }
  return (
    <ul className="max-h-60 overflow-y-auto" role="listbox" aria-label="Allowed suppliers">
      {suppliers.map((row, index) => (
        <li key={row.supplierId} className={cn(index > 0 && "border-t border-border/60")}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(row)}
            className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm transition-colors duration-150 hover:bg-secondary"
          >
            <span className="min-w-0 truncate font-medium">{row.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {row.unitPrice ? `LKR ${row.unitPrice}` : "No price"}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function OsfBoardBucketView() {
  const router = useRouter();
  const {
    bucket,
    hydrated,
    updateItemLines,
    enrichBucketDisplay,
    removeFromBucket,
    clearBucket,
  } = useOsfBoardBucket();
  const [pending, startTransition] = useTransition();
  const [supplierState, setSupplierState] = useState<Record<string, ItemSupplierState>>({});
  const [applyAllOpen, setApplyAllOpen] = useState(false);
  const [applyAllLoading, setApplyAllLoading] = useState(false);
  const [dialog, setDialog] = useState<{
    workingItemId: string;
    supplier: RecentSupplierRow;
    defaultQty: string;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expectedDate, setExpectedDate] = useState("");
  const [cashPriceIds, setCashPriceIds] = useState<Set<string>>(new Set());
  const enrichedKeyRef = useRef("");

  const bucketStateKey = bucket.map((item) => item.workingItemId).join("|");
  const [syncedBucketKey, setSyncedBucketKey] = useState(bucketStateKey);
  if (bucketStateKey !== syncedBucketKey) {
    setSyncedBucketKey(bucketStateKey);
    setSupplierState((prev) => {
      const next: Record<string, ItemSupplierState> = {};
      for (const item of bucket) {
        next[item.workingItemId] = prev[item.workingItemId] ?? emptySupplierState();
      }
      return next;
    });
  }

  useEffect(() => {
    if (!hydrated || !bucket.length) {
      enrichedKeyRef.current = "";
      return;
    }
    const key = bucket
      .map((item) => item.workingItemId)
      .sort()
      .join("|");
    if (enrichedKeyRef.current === key) return;
    let cancelled = false;
    void loadOsfBoardBucketDetailsAction(bucket.map((item) => item.workingItemId)).then(
      (result) => {
        if (cancelled) return;
        if (!result.ok || !result.items?.length) return;
        enrichedKeyRef.current = key;
        enrichBucketDisplay(result.items);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hydrated, bucket, enrichBucketDisplay]);

  const applyAllSuppliers = useMemo(() => {
    if (!bucket.length) return null as RecentSupplierRow[] | null;
    const lists = bucket.map(
      (item) => supplierState[item.workingItemId]?.suppliers ?? null,
    );
    if (lists.some((list) => list === null)) return null;
    if (lists.some((list) => !list?.length)) return [] as RecentSupplierRow[];

    const [first, ...rest] = lists as RecentSupplierRow[][];
    const shared = first.filter((row) =>
      rest.every((list) => list.some((entry) => entry.supplierId === row.supplierId)),
    );
    return shared.sort((a, b) => a.name.localeCompare(b.name));
  }, [bucket, supplierState]);

  // openList: per-item toggle opens that item's dropdown; the "for all items"
  // loader must not, or every item's dropdown pops open at once.
  const loadSuppliersForItem = async (item: OsfBoardBucketItem, openList: boolean) => {
    const existing = supplierState[item.workingItemId];
    if (existing?.suppliers) return existing.suppliers;
    setSupplierState((prev) => {
      const current = prev[item.workingItemId] ?? emptySupplierState();
      return {
        ...prev,
        [item.workingItemId]: { ...current, loading: true, error: null },
      };
    });
    const result = await loadRecentSuppliersAction(item.sku);
    let suppliers: RecentSupplierRow[] = [];
    setSupplierState((prev) => {
      const current = prev[item.workingItemId] ?? emptySupplierState();
      if (!result.ok || !result.suppliers) {
        return {
          ...prev,
          [item.workingItemId]: {
            ...current,
            loading: false,
            error: result.error ?? "Unable to load suppliers.",
            listOpen: openList,
          },
        };
      }
      suppliers = result.suppliers;
      return {
        ...prev,
        [item.workingItemId]: {
          suppliers: result.suppliers,
          loading: false,
          error: null,
          listOpen: openList,
        },
      };
    });
    return result.ok ? suppliers : null;
  };

  const handleToggleItemSuppliers = (item: OsfBoardBucketItem) => {
    const state = supplierState[item.workingItemId] ?? emptySupplierState();
    if (state.listOpen) {
      setSupplierState((prev) => ({
        ...prev,
        [item.workingItemId]: { ...state, listOpen: false },
      }));
      return;
    }
    if (state.suppliers) {
      setSupplierState((prev) => ({
        ...prev,
        [item.workingItemId]: { ...state, listOpen: true },
      }));
      return;
    }
    startTransition(async () => {
      await loadSuppliersForItem(item, true);
    });
  };

  const handleToggleApplyAll = () => {
    if (applyAllOpen) {
      setApplyAllOpen(false);
      return;
    }
    setApplyAllOpen(true);
    const missing = bucket.filter(
      (item) => !(supplierState[item.workingItemId]?.suppliers),
    );
    if (!missing.length) return;
    setApplyAllLoading(true);
    startTransition(async () => {
      await Promise.all(missing.map((item) => loadSuppliersForItem(item, false)));
      setApplyAllLoading(false);
    });
  };

  const handlePickItemSupplier = (
    item: OsfBoardBucketItem,
    supplier: RecentSupplierRow,
  ) => {
    const existing = item.lines.find((line) => line.supplierId === supplier.supplierId);
    setDialog({
      workingItemId: item.workingItemId,
      supplier,
      defaultQty: existing?.quantity ?? leftToOrderQty(item.reorderQty, item.onOrderQty),
    });
  };

  // Supplier-for-all only assigns the supplier. Each item gets its own suggested
  // reorder qty (editable inline per item) and its own recent price for that
  // supplier — never one shared qty across different SKUs.
  const handlePickApplyAllSupplier = (supplier: RecentSupplierRow) => {
    if (!bucket.length) return;
    for (const item of bucket) {
      const itemSupplier =
        supplierState[item.workingItemId]?.suppliers?.find(
          (row) => row.supplierId === supplier.supplierId,
        ) ?? supplier;
      const existing = item.lines.find((line) => line.supplierId === supplier.supplierId);
      const line: OsfBoardBucketLine = {
        supplierId: supplier.supplierId,
        supplierName: itemSupplier.name,
        quantity: existing?.quantity || leftToOrderQty(item.reorderQty, item.onOrderQty),
        unitPrice: itemSupplier.unitPrice,
        pricedAt: itemSupplier.pricedAt,
      };
      const bySupplier = new Map(item.lines.map((row) => [row.supplierId, row]));
      bySupplier.set(line.supplierId, line);
      updateItemLines(item.workingItemId, [...bySupplier.values()]);
    }
    setApplyAllOpen(false);
    setSupplierState((prev) => {
      const next: Record<string, ItemSupplierState> = {};
      for (const [id, state] of Object.entries(prev)) next[id] = { ...state, listOpen: false };
      return next;
    });
    setError(null);
    setMessage(`Applied ${supplier.name} to all items with each item's reorder qty. Adjust qty per item below.`);
  };

  const handleLineQtyChange = (workingItemId: string, supplierId: string, quantity: string) => {
    const item = bucket.find((row) => row.workingItemId === workingItemId);
    if (!item) return;
    updateItemLines(
      workingItemId,
      item.lines.map((line) => (line.supplierId === supplierId ? { ...line, quantity } : line)),
    );
  };

  const handleConfirmQty = (quantity: string) => {
    if (!dialog) return;
    const line: OsfBoardBucketLine = {
      supplierId: dialog.supplier.supplierId,
      supplierName: dialog.supplier.name,
      quantity,
      unitPrice: dialog.supplier.unitPrice,
      pricedAt: dialog.supplier.pricedAt,
    };

    if (dialog.workingItemId) {
      const item = bucket.find((row) => row.workingItemId === dialog.workingItemId);
      const existing = item?.lines ?? [];
      const bySupplier = new Map(existing.map((row) => [row.supplierId, row]));
      bySupplier.set(line.supplierId, line);
      updateItemLines(dialog.workingItemId, [...bySupplier.values()]);
      setSupplierState((prev) => {
        const current = prev[dialog.workingItemId!] ?? emptySupplierState();
        return {
          ...prev,
          [dialog.workingItemId!]: { ...current, listOpen: false },
        };
      });
    }
    setDialog(null);
    setError(null);
  };

  const handleRemoveLine = (workingItemId: string, supplierId: string) => {
    const item = bucket.find((row) => row.workingItemId === workingItemId);
    if (!item) return;
    updateItemLines(
      workingItemId,
      item.lines.filter((line) => line.supplierId !== supplierId),
    );
  };

  const buildAllocations = () => {
    const allocations: Array<{ workingItemId: string; supplierId: string; quantity: string }> = [];
    for (const item of bucket) {
      for (const line of item.lines) {
        const quantity = line.quantity.trim();
        if (!quantity) continue;
        allocations.push({
          workingItemId: item.workingItemId,
          supplierId: line.supplierId,
          quantity,
        });
      }
    }
    return allocations;
  };

  const handleSendAll = () => {
    const allocations = buildAllocations();
    setError(null);
    setMessage(null);
    if (!allocations.length) {
      setError("Select a supplier and enter qty for at least one item before sending.");
      return;
    }
    if (allocations.length > OSF_BOARD_BUCKET_MAX_ALLOCATIONS) {
      setError(`Too many allocations (max ${OSF_BOARD_BUCKET_MAX_ALLOCATIONS}).`);
      return;
    }
    startTransition(async () => {
      const result = await sendOsfBoardBulkAllocationAction({
        allocations,
        expectedDeliveryDate: expectedDate,
        cashPriceWorkingItemIds: [...cashPriceIds],
      });
      if (!result.ok) {
        setError(result.error ?? "Unable to send requests.");
        return;
      }
      clearBucket();
      setMessage(`Sent ${result.requestCount ?? allocations.length} supplier request(s).`);
      router.refresh();
    });
  };

  const handleClear = () => {
    clearBucket();
    setMessage(null);
    setError(null);
  };

  if (!hydrated) {
    return <p className="text-sm text-muted-foreground">Loading bucket…</p>;
  }

  return (
    <div className="flex flex-col gap-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            Request bucket ({bucket.length})
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Select Supplier shows brand-allowed suppliers. Pick one, enter qty, then send.
          </p>
        </div>
        <Link
          href="/staff/osf"
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11 justify-center" }))}
        >
          Back to OSF board
        </Link>
      </div>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}

      {!bucket.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          Bucket is empty. On the OSF board choose Supplier, enter qty, then ADD.
        </p>
      ) : (
        <div className="space-y-6">
          <div className={cn("relative z-20 rounded-xl border bg-card p-4", applyAllOpen && "z-40")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">Supplier for all items</p>
              <div className="relative">
                <button
                  type="button"
                  disabled={pending}
                  aria-expanded={applyAllOpen}
                  aria-haspopup="listbox"
                  aria-busy={applyAllLoading || undefined}
                  onClick={handleToggleApplyAll}
                  className={cn(
                    buttonVariants({
                      className:
                        "min-h-11 justify-between gap-2 px-4 text-sm font-medium",
                    }),
                  )}
                >
                  <span>Select Supplier</span>
                  <ChevronIcon open={applyAllOpen} />
                </button>
                {applyAllOpen ? (
                  <div className="absolute end-0 top-[calc(100%+0.25rem)] z-50 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg">
                    <SupplierDropdownPanel
                      suppliers={applyAllSuppliers}
                      loading={applyAllLoading || applyAllSuppliers === null}
                      emptyMessage="No shared brand-allowed supplier across these items. Pick per item below."
                      disabled={pending}
                      onPick={handlePickApplyAllSupplier}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <ul className="space-y-4">
            {bucket.map((item) => {
              const state = supplierState[item.workingItemId] ?? emptySupplierState();
              const meta = [
                item.brandName,
                item.sku,
                item.priorityLabel ? `Priority ${item.priorityLabel}` : null,
              ]
                .filter(Boolean)
                .join(" · ");
              const openRequestLabel = osfOpenRequestBadgeLabel(item.openRequest);

              return (
                <li
                  key={item.workingItemId}
                  className={cn(
                    "relative rounded-xl border bg-card",
                    state.listOpen && "z-30",
                  )}
                >
                  <div className="flex flex-col gap-4 p-4 lg:flex-row lg:items-stretch">
                    <div className="relative w-full shrink-0 overflow-hidden rounded-lg border bg-muted sm:w-40 lg:w-44">
                      <ProductPhoto
                        url={item.photo ?? undefined}
                        alt={item.name}
                        variant="hero"
                        linkable={false}
                      />
                      <span className="absolute end-2 top-2 max-w-[80%] truncate rounded-md bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground">
                        {item.sku}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-3">
                          <h2 className="min-w-0 text-base font-semibold leading-snug [overflow-wrap:anywhere]">
                            {item.name}
                          </h2>
                          <button
                            type="button"
                            onClick={() => removeFromBucket(item.workingItemId)}
                            className={cn(
                              buttonVariants({
                                variant: "outline",
                                className:
                                  "min-h-11 shrink-0 justify-center px-3 text-sm font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive",
                              }),
                            )}
                            aria-label={`Remove ${item.name} from bucket`}
                          >
                            Remove
                          </button>
                        </div>
                        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          {meta}
                        </p>
                        <label className="flex min-h-11 items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={cashPriceIds.has(item.workingItemId)}
                            onChange={(event) =>
                              setCashPriceIds((prev) => {
                                const next = new Set(prev)
                                if (event.target.checked) next.add(item.workingItemId)
                                else next.delete(item.workingItemId)
                                return next
                              })
                            }
                            className="size-4"
                          />
                          Ask for cash price
                        </label>
                        {openRequestLabel ? (
                          <div className="space-y-1 pt-1">
                            <Badge variant="warning">{openRequestLabel}</Badge>
                            <p className="text-xs text-muted-foreground">
                              Another request can still be sent.
                            </p>
                          </div>
                        ) : null}
                      </div>

                      <dl className="grid grid-cols-3 gap-3 text-sm">
                        <div>
                          <dt className="text-xs text-muted-foreground">Reorder qty</dt>
                          <dd className="tabular-nums font-medium">{item.reorderQty}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">ROP</dt>
                          <dd className="tabular-nums font-medium">{item.rop ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Stock</dt>
                          <dd className="tabular-nums font-medium">
                            {item.stockOnHand ?? "—"}
                          </dd>
                        </div>
                      </dl>

                      <OsfOrderProgress
                        reorderQty={item.reorderQty}
                        requestedQty={item.openRequest?.requestedQty}
                        onOrderQty={item.onOrderQty}
                      />

                      <div className="relative max-w-xs">
                        <button
                          type="button"
                          disabled={pending || state.loading}
                          aria-expanded={state.listOpen}
                          aria-haspopup="listbox"
                          aria-busy={state.loading || undefined}
                          onClick={() => handleToggleItemSuppliers(item)}
                          className={cn(
                            buttonVariants({
                              className:
                                "min-h-11 w-full justify-between gap-2 px-4 text-sm font-medium",
                            }),
                          )}
                        >
                          <span>Select Supplier</span>
                          <ChevronIcon open={state.listOpen} />
                        </button>

                        {state.listOpen ? (
                          <div className="absolute start-0 top-[calc(100%+0.25rem)] z-50 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg">
                            <SupplierDropdownPanel
                              suppliers={state.suppliers}
                              loading={state.loading}
                              emptyMessage="No suppliers available. Under Admin → Suppliers, assign the brand and link the supplier to Cosmo, then try again."
                              disabled={pending}
                              onPick={(supplier) => handlePickItemSupplier(item, supplier)}
                            />
                          </div>
                        ) : null}

                        {state.error ? (
                          <p role="alert" className="mt-2 text-sm text-destructive">
                            {state.error}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-col justify-center gap-2 border-t pt-3 lg:w-52 lg:border-s lg:border-t-0 lg:ps-4 lg:pt-0">
                      {item.lines.length ? (
                        item.lines.map((line) => (
                          <div
                            key={line.supplierId}
                            className="flex min-h-11 items-center justify-between gap-3 rounded-md bg-secondary px-3 py-2 text-sm"
                          >
                            <span className="min-w-0 truncate font-medium">
                              {line.supplierName}
                            </span>
                            <div className="flex shrink-0 items-center gap-2">
                              <input
                                inputMode="decimal"
                                value={line.quantity}
                                onChange={(event) =>
                                  handleLineQtyChange(
                                    item.workingItemId,
                                    line.supplierId,
                                    event.target.value,
                                  )
                                }
                                aria-label={`Qty for ${line.supplierName}`}
                                placeholder={leftToOrderQty(item.reorderQty, item.onOrderQty) || "Qty"}
                                className="h-9 w-16 rounded-md border bg-background px-2 text-center text-sm font-medium tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveLine(item.workingItemId, line.supplierId)
                                }
                                className="text-xs text-muted-foreground transition-colors duration-150 hover:text-destructive"
                                aria-label={`Remove ${line.supplierName}`}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Chosen supplier and qty appear here.
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="sticky bottom-0 z-10 flex flex-wrap items-end gap-2 border-t bg-background/95 py-3 backdrop-blur-sm">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Expected delivery date</span>
              <input
                type="date"
                value={expectedDate}
                disabled={pending}
                onChange={(event) => setExpectedDate(event.target.value)}
                className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={pending || !bucket.length}
              onClick={handleClear}
              className={cn(
                buttonVariants({
                  variant: "outline",
                  className: "min-h-11 justify-center",
                }),
              )}
            >
              Clear bucket
            </button>
            <button
              type="button"
              disabled={pending || !bucket.length}
              aria-busy={pending || undefined}
              onClick={handleSendAll}
              className={cn(buttonVariants({ className: "min-h-11 flex-1 justify-center" }))}
            >
              Send requests
            </button>
          </div>
        </div>
      )}

      <OsfSupplierQtyDialog
        key={
          dialog
            ? `${dialog.workingItemId}:${dialog.supplier.supplierId}:${dialog.defaultQty}`
            : "closed"
        }
        open={Boolean(dialog)}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        supplier={dialog?.supplier ?? null}
        defaultQty={dialog?.defaultQty ?? ""}
        confirmLabel="Add"
        onConfirm={handleConfirmQty}
      />
    </div>
  );
}
