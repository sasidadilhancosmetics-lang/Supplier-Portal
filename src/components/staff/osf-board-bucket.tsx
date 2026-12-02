"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import {
  loadRecentSuppliersAction,
  sendOsfBoardBulkAllocationAction,
  type RecentSupplierRow,
} from "@/app/staff/osf/actions";
import { buttonVariants } from "@/components/ui/button";
import {
  clearOsfBoardBucket,
  mergeOsfBoardBucketItems,
  OSF_BOARD_BUCKET_MAX_ALLOCATIONS,
  OSF_BOARD_BUCKET_MAX_ITEMS,
  readOsfBoardBucket,
  writeOsfBoardBucket,
  type OsfBoardBucketItem,
} from "@/lib/osf-board/bucket-storage";
import { cn } from "@/lib/utils";

const BUCKET_HREF = "/staff/osf/bucket";

type ItemSupplierState = {
  suppliers: RecentSupplierRow[] | null;
  qtyBySupplier: Record<string, string>;
  loading: boolean;
  error: string | null;
};

type BucketContextValue = {
  companyId: string;
  bucket: OsfBoardBucketItem[];
  hydrated: boolean;
  addItemToBucket: (item: OsfBoardBucketItem) => { ok: boolean; reason?: string };
  isInBucket: (workingItemId: string) => boolean;
  removeFromBucket: (workingItemId: string) => void;
  clearBucket: () => void;
};

const BucketContext = createContext<BucketContextValue | null>(null);

function useBucketContext(): BucketContextValue {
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

  useEffect(() => {
    setBucket(readOsfBoardBucket(companyId));
    setHydrated(true);
  }, [companyId]);

  useEffect(() => {
    if (!hydrated) return;
    writeOsfBoardBucket(companyId, bucket);
  }, [bucket, companyId, hydrated]);

  const addItemToBucket = useCallback((item: OsfBoardBucketItem) => {
    let result: { ok: boolean; reason?: string } = { ok: true };
    setBucket((prev) => {
      if (prev.some((row) => row.workingItemId === item.workingItemId)) {
        result = { ok: true };
        return prev.map((row) => (row.workingItemId === item.workingItemId ? item : row));
      }
      const merged = mergeOsfBoardBucketItems(prev, [item]);
      if (merged.skipped > 0) {
        result = { ok: false, reason: `Bucket is full (max ${OSF_BOARD_BUCKET_MAX_ITEMS}).` };
        return prev;
      }
      result = { ok: true };
      return merged.items;
    });
    return result;
  }, []);

  const isInBucket = useCallback(
    (workingItemId: string) => bucket.some((item) => item.workingItemId === workingItemId),
    [bucket],
  );

  const removeFromBucket = useCallback((workingItemId: string) => {
    setBucket((prev) => prev.filter((item) => item.workingItemId !== workingItemId));
  }, []);

  const clearBucket = useCallback(() => {
    setBucket([]);
    clearOsfBoardBucket(companyId);
  }, [companyId]);

  const value = useMemo<BucketContextValue>(
    () => ({
      companyId,
      bucket,
      hydrated,
      addItemToBucket,
      isInBucket,
      removeFromBucket,
      clearBucket,
    }),
    [
      companyId,
      bucket,
      hydrated,
      addItemToBucket,
      isInBucket,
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

export function OsfBoardAddButton({ item }: { item: OsfBoardBucketItem }) {
  const { addItemToBucket, isInBucket } = useBucketContext();
  const inBucket = isInBucket(item.workingItemId);
  const [flash, setFlash] = useState<string | null>(null);

  const handleAdd = () => {
    const result = addItemToBucket(item);
    if (!result.ok) {
      setFlash(result.reason ?? "Unable to add.");
      return;
    }
    setFlash(null);
  };

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <button
        type="button"
        onClick={handleAdd}
        aria-pressed={inBucket}
        className={cn(
          buttonVariants({
            className:
              "h-auto min-h-11 w-full justify-end whitespace-normal px-3 text-right text-xs leading-tight transition-colors duration-150",
          }),
        )}
      >
        {inBucket ? "Added" : "ADD"}
      </button>
      {flash ? (
        <p role="alert" className="text-xs text-destructive">
          {flash}
        </p>
      ) : null}
      {inBucket ? (
        <Link
          href={BUCKET_HREF}
          className="inline-flex min-h-8 w-full items-center justify-center text-xs underline"
        >
          View bucket
        </Link>
      ) : null}
    </div>
  );
}

function OsfBoardBucketFab() {
  const { bucket, hydrated } = useBucketContext();
  if (!hydrated || !bucket.length) return null;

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
  return { suppliers: null, qtyBySupplier: {}, loading: false, error: null };
}

export function OsfBoardBucketView() {
  const router = useRouter();
  const { bucket, hydrated, removeFromBucket, clearBucket } = useBucketContext();
  const [pending, startTransition] = useTransition();
  const [supplierState, setSupplierState] = useState<Record<string, ItemSupplierState>>({});
  const [applySupplierId, setApplySupplierId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSupplierState((prev) => {
      const next: Record<string, ItemSupplierState> = {};
      for (const item of bucket) {
        next[item.workingItemId] = prev[item.workingItemId] ?? emptySupplierState();
      }
      return next;
    });
  }, [bucket]);

  const knownSuppliers = useMemo(() => {
    const byId = new Map<string, RecentSupplierRow>();
    for (const state of Object.values(supplierState)) {
      for (const row of state.suppliers ?? []) {
        byId.set(row.supplierId, row);
      }
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [supplierState]);

  const handleLoadSuppliers = (item: OsfBoardBucketItem) => {
    setSupplierState((prev) => ({
      ...prev,
      [item.workingItemId]: {
        ...(prev[item.workingItemId] ?? emptySupplierState()),
        loading: true,
        error: null,
      },
    }));
    startTransition(async () => {
      const result = await loadRecentSuppliersAction(item.sku);
      setSupplierState((prev) => {
        const current = prev[item.workingItemId] ?? emptySupplierState();
        if (!result.ok || !result.suppliers) {
          return {
            ...prev,
            [item.workingItemId]: {
              ...current,
              loading: false,
              error: result.error ?? "Unable to load suppliers.",
            },
          };
        }
        const qtyBySupplier = { ...current.qtyBySupplier };
        for (const row of result.suppliers) {
          if (qtyBySupplier[row.supplierId] === undefined) {
            qtyBySupplier[row.supplierId] = "";
          }
        }
        return {
          ...prev,
          [item.workingItemId]: {
            suppliers: result.suppliers,
            qtyBySupplier,
            loading: false,
            error: null,
          },
        };
      });
    });
  };

  const handleQtyChange = (workingItemId: string, supplierId: string, value: string) => {
    setSupplierState((prev) => {
      const current = prev[workingItemId] ?? emptySupplierState();
      return {
        ...prev,
        [workingItemId]: {
          ...current,
          qtyBySupplier: { ...current.qtyBySupplier, [supplierId]: value },
        },
      };
    });
  };

  const ensureSupplierOnItem = (
    state: ItemSupplierState,
    supplier: RecentSupplierRow,
    defaultQty: string,
  ): ItemSupplierState => {
    const suppliers = state.suppliers ?? [];
    const hasSupplier = suppliers.some((row) => row.supplierId === supplier.supplierId);
    const nextSuppliers = hasSupplier ? suppliers : [...suppliers, supplier];
    const qtyBySupplier = { ...state.qtyBySupplier };
    if (!(qtyBySupplier[supplier.supplierId] ?? "").trim()) {
      qtyBySupplier[supplier.supplierId] = defaultQty;
    }
    return {
      ...state,
      suppliers: nextSuppliers,
      qtyBySupplier,
    };
  };

  const handleApplySupplierToAll = () => {
    const supplier = knownSuppliers.find((row) => row.supplierId === applySupplierId);
    if (!supplier) return;
    setSupplierState((prev) => {
      const next = { ...prev };
      for (const item of bucket) {
        const current = next[item.workingItemId] ?? emptySupplierState();
        next[item.workingItemId] = ensureSupplierOnItem(current, supplier, item.reorderQty);
      }
      return next;
    });
    setMessage(`Applied ${supplier.name} to all bucket items. Adjust qty per item as needed.`);
    setError(null);
  };

  const handleApplySupplierToItemLine = (
    sourceItemId: string,
    supplier: RecentSupplierRow,
  ) => {
    setSupplierState((prev) => {
      const next = { ...prev };
      for (const item of bucket) {
        const current = next[item.workingItemId] ?? emptySupplierState();
        const defaultQty =
          item.workingItemId === sourceItemId
            ? (current.qtyBySupplier[supplier.supplierId] ?? item.reorderQty)
            : item.reorderQty;
        next[item.workingItemId] = ensureSupplierOnItem(current, supplier, defaultQty);
      }
      return next;
    });
    setMessage(`Applied ${supplier.name} to all bucket items.`);
    setError(null);
  };

  const buildAllocations = () => {
    const allocations: Array<{ workingItemId: string; supplierId: string; quantity: string }> = [];
    for (const item of bucket) {
      const state = supplierState[item.workingItemId];
      if (!state) continue;
      for (const [supplierId, qty] of Object.entries(state.qtyBySupplier)) {
        const quantity = qty.trim();
        if (!quantity) continue;
        allocations.push({
          workingItemId: item.workingItemId,
          supplierId,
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
      setError("Enter at least one quantity for a supplier before sending.");
      return;
    }
    if (allocations.length > OSF_BOARD_BUCKET_MAX_ALLOCATIONS) {
      setError(`Too many allocations (max ${OSF_BOARD_BUCKET_MAX_ALLOCATIONS}). Remove some qty lines.`);
      return;
    }
    startTransition(async () => {
      const result = await sendOsfBoardBulkAllocationAction({ allocations });
      if (!result.ok) {
        setError(result.error ?? "Unable to send requests.");
        return;
      }
      clearBucket();
      setSupplierState({});
      setApplySupplierId("");
      setMessage(`Sent ${result.requestCount ?? allocations.length} supplier request(s).`);
      router.refresh();
    });
  };

  const handleClear = () => {
    clearBucket();
    setSupplierState({});
    setApplySupplierId("");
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
            Assign one supplier to all items, or different suppliers per item. Multiple suppliers on one SKU are fine.
          </p>
        </div>
        <Link
          href="/staff/osf"
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          Back to OSF board
        </Link>
      </div>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}

      {!bucket.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          Bucket is empty. Tap ADD on an OSF board card, then open the bucket again.
        </p>
      ) : (
        <div className="space-y-6">
          {knownSuppliers.length ? (
            <div className="space-y-2 rounded-lg border p-4">
              <p className="text-sm font-medium">Apply one supplier to all items</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="grid min-w-0 flex-1 gap-1 text-sm">
                  Supplier
                  <select
                    value={applySupplierId}
                    onChange={(event) => setApplySupplierId(event.target.value)}
                    className="min-h-11 w-full rounded-md border bg-background px-3"
                  >
                    <option value="">Select supplier</option>
                    {knownSuppliers.map((row) => (
                      <option key={row.supplierId} value={row.supplierId}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={pending || !applySupplierId}
                  onClick={handleApplySupplierToAll}
                  className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
                >
                  Apply to all
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Uses reorder qty as the starting qty per item. Edit any line before send.
              </p>
            </div>
          ) : null}

          <ul className="space-y-4">
            {bucket.map((item) => {
              const state = supplierState[item.workingItemId] ?? emptySupplierState();
              return (
                <li key={item.workingItemId} className="space-y-3 rounded-lg border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium [overflow-wrap:anywhere]">{item.name}</p>
                      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        {item.brandName} · {item.sku} · Reorder {item.reorderQty}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromBucket(item.workingItemId)}
                      className={cn(buttonVariants({ variant: "ghost", className: "min-h-11 shrink-0" }))}
                    >
                      Remove
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={pending || state.loading}
                    aria-busy={state.loading || undefined}
                    onClick={() => handleLoadSuppliers(item)}
                    className={cn(buttonVariants({ variant: "outline", className: "min-h-11 w-full" }))}
                  >
                    {state.suppliers ? "Refresh suppliers" : "Load suppliers"}
                  </button>

                  {state.error ? (
                    <p role="alert" className="text-sm text-destructive">{state.error}</p>
                  ) : null}

                  {state.suppliers && !state.suppliers.length ? (
                    <p className="text-sm text-muted-foreground" role="status">
                      No active registered suppliers yet.
                    </p>
                  ) : null}

                  {state.suppliers?.length ? (
                    <ul className="space-y-2">
                      {state.suppliers.map((row) => (
                        <li key={row.supplierId} className="space-y-2 rounded-md border p-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium [overflow-wrap:anywhere]">{row.name}</p>
                            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                              {row.cosmoSupplierCode ? `${row.cosmoSupplierCode} · ` : ""}
                              {row.source === "catalogue" && row.unitPrice
                                ? `Last catalogue LKR ${row.unitPrice}${row.moq ? ` · MOQ ${row.moq}` : ""}`
                                : "Registered supplier"}
                            </p>
                          </div>
                          <label className="grid gap-1 text-sm">
                            Qty
                            <input
                              inputMode="decimal"
                              value={state.qtyBySupplier[row.supplierId] ?? ""}
                              onChange={(event) =>
                                handleQtyChange(
                                  item.workingItemId,
                                  row.supplierId,
                                  event.target.value,
                                )
                              }
                              className="min-h-11 w-full rounded-md border bg-background px-3"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => handleApplySupplierToItemLine(item.workingItemId, row)}
                            className={cn(buttonVariants({ variant: "ghost", className: "min-h-11 w-full" }))}
                          >
                            Use this supplier for all items
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t bg-background/95 py-3 backdrop-blur-sm">
            <button
              type="button"
              disabled={pending || !bucket.length}
              onClick={handleClear}
              className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
            >
              Clear bucket
            </button>
            <button
              type="button"
              disabled={pending || !bucket.length}
              aria-busy={pending || undefined}
              onClick={handleSendAll}
              className={cn(buttonVariants({ className: "min-h-11 flex-1" }))}
            >
              Send requests
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
