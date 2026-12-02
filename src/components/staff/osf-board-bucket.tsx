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
import { OsfSupplierQtyDialog } from "@/components/staff/osf-supplier-qty-dialog";
import { buttonVariants } from "@/components/ui/button";
import {
  clearOsfBoardBucket,
  mergeOsfBoardBucketItems,
  OSF_BOARD_BUCKET_MAX_ALLOCATIONS,
  OSF_BOARD_BUCKET_MAX_ITEMS,
  readOsfBoardBucket,
  writeOsfBoardBucket,
  type OsfBoardBucketItem,
  type OsfBoardBucketLine,
} from "@/lib/osf-board/bucket-storage";
import { cn } from "@/lib/utils";

const BUCKET_HREF = "/staff/osf/bucket";

type ItemSupplierState = {
  suppliers: RecentSupplierRow[] | null;
  loading: boolean;
  error: string | null;
};

type BucketContextValue = {
  companyId: string;
  bucket: OsfBoardBucketItem[];
  hydrated: boolean;
  addItemToBucket: (item: OsfBoardBucketItem) => { ok: boolean; reason?: string };
  isInBucket: (workingItemId: string) => boolean;
  updateItemLines: (workingItemId: string, lines: OsfBoardBucketLine[]) => void;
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
        const merged = mergeOsfBoardBucketItems(prev, [item]);
        result = { ok: true };
        return merged.items;
      }
      if (prev.length >= OSF_BOARD_BUCKET_MAX_ITEMS) {
        result = { ok: false, reason: `Bucket is full (max ${OSF_BOARD_BUCKET_MAX_ITEMS}).` };
        return prev;
      }
      const merged = mergeOsfBoardBucketItems(prev, [item]);
      result = { ok: true };
      return merged.items;
    });
    return result;
  }, []);

  const isInBucket = useCallback(
    (workingItemId: string) => bucket.some((item) => item.workingItemId === workingItemId),
    [bucket],
  );

  const updateItemLines = useCallback((workingItemId: string, lines: OsfBoardBucketLine[]) => {
    setBucket((prev) =>
      prev.map((item) =>
        item.workingItemId === workingItemId ? { ...item, lines } : item,
      ),
    );
  }, []);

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
      updateItemLines,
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
  const { bucket, hydrated } = useOsfBoardBucket();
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
  return { suppliers: null, loading: false, error: null };
}

export function OsfBoardBucketView() {
  const router = useRouter();
  const {
    bucket,
    hydrated,
    updateItemLines,
    removeFromBucket,
    clearBucket,
  } = useOsfBoardBucket();
  const [pending, startTransition] = useTransition();
  const [supplierState, setSupplierState] = useState<Record<string, ItemSupplierState>>({});
  const [selectValueByItem, setSelectValueByItem] = useState<Record<string, string>>({});
  const [applySupplierId, setApplySupplierId] = useState("");
  const [dialog, setDialog] = useState<{
    mode: "item" | "applyAll";
    workingItemId?: string;
    supplier: RecentSupplierRow;
    defaultQty: string;
  } | null>(null);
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

  useEffect(() => {
    if (!hydrated || !bucket.length) return;
    let cancelled = false;
    const missing = bucket.filter((item) => {
      const state = supplierState[item.workingItemId];
      return !state?.suppliers && !state?.loading;
    });
    if (!missing.length) return;

    setSupplierState((prev) => {
      const next = { ...prev };
      for (const item of missing) {
        const current = next[item.workingItemId] ?? emptySupplierState();
        next[item.workingItemId] = { ...current, loading: true, error: null };
      }
      return next;
    });

    void (async () => {
      await Promise.all(
        missing.map(async (item) => {
          const result = await loadRecentSuppliersAction(item.sku);
          if (cancelled) return;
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
            return {
              ...prev,
              [item.workingItemId]: {
                suppliers: result.suppliers,
                loading: false,
                error: null,
              },
            };
          });
        }),
      );
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, bucket.map((item) => item.workingItemId).join("|")]);

  const knownSuppliers = useMemo(() => {
    const byId = new Map<string, RecentSupplierRow>();
    for (const state of Object.values(supplierState)) {
      for (const row of state.suppliers ?? []) {
        byId.set(row.supplierId, row);
      }
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [supplierState]);

  const handleSelectSupplier = (item: OsfBoardBucketItem, supplierId: string) => {
    setSelectValueByItem((prev) => ({ ...prev, [item.workingItemId]: "" }));
    if (!supplierId) return;
    const state = supplierState[item.workingItemId];
    const supplier = state?.suppliers?.find((row) => row.supplierId === supplierId);
    if (!supplier) return;
    const existing = item.lines.find((line) => line.supplierId === supplierId);
    setDialog({
      mode: "item",
      workingItemId: item.workingItemId,
      supplier,
      defaultQty: existing?.quantity ?? item.reorderQty,
    });
  };

  const handleApplySupplierChange = (supplierId: string) => {
    setApplySupplierId(supplierId);
    if (!supplierId) return;
    const supplier = knownSuppliers.find((row) => row.supplierId === supplierId);
    if (!supplier || !bucket.length) return;
    setDialog({
      mode: "applyAll",
      supplier,
      defaultQty: bucket[0]?.reorderQty ?? "1",
    });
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

    if (dialog.mode === "applyAll") {
      for (const item of bucket) {
        const bySupplier = new Map(item.lines.map((row) => [row.supplierId, row]));
        bySupplier.set(line.supplierId, line);
        updateItemLines(item.workingItemId, [...bySupplier.values()]);
      }
      setMessage(`Applied ${dialog.supplier.name} to all items.`);
    } else if (dialog.workingItemId) {
      const item = bucket.find((row) => row.workingItemId === dialog.workingItemId);
      const existing = item?.lines ?? [];
      const bySupplier = new Map(existing.map((row) => [row.supplierId, row]));
      bySupplier.set(line.supplierId, line);
      updateItemLines(dialog.workingItemId, [...bySupplier.values()]);
    }
    setApplySupplierId("");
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
      const result = await sendOsfBoardBulkAllocationAction({ allocations });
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
            Apply one supplier to all items, or pick per item. Choosing a supplier opens qty with recent price and date. Then send requests.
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
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <p className="text-sm font-medium">Supplier for all items</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                <span className="text-muted-foreground">Supplier</span>
                <select
                  value={applySupplierId}
                  disabled={pending || !knownSuppliers.length}
                  onChange={(event) => handleApplySupplierChange(event.target.value)}
                  className="min-h-11 w-full rounded-md border border-primary bg-primary px-3 text-center text-sm font-medium text-primary-foreground disabled:opacity-60"
                >
                  <option value="">
                    {knownSuppliers.length ? "Select supplier" : "Loading suppliers…"}
                  </option>
                  {knownSuppliers.map((row) => (
                    <option key={row.supplierId} value={row.supplierId}>
                      {row.name}
                      {row.unitPrice ? ` · LKR ${row.unitPrice}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Selecting a supplier opens the qty popup, then applies that supplier and qty to every item.
            </p>
          </div>

          <ul className="space-y-4">
            {bucket.map((item) => {
              const state = supplierState[item.workingItemId] ?? emptySupplierState();
              return (
                <li key={item.workingItemId} className="space-y-3 rounded-xl border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold [overflow-wrap:anywhere]">{item.name}</p>
                      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        {item.brandName} · {item.sku} · Reorder {item.reorderQty}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromBucket(item.workingItemId)}
                      className={cn(
                        buttonVariants({
                          variant: "ghost",
                          className: "min-h-11 shrink-0 justify-center",
                        }),
                      )}
                    >
                      Remove
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)] sm:items-start">
                    <label className="grid min-w-0 gap-1 text-sm">
                      <span className="text-muted-foreground">Supplier</span>
                      <select
                        value={selectValueByItem[item.workingItemId] ?? ""}
                        disabled={pending || state.loading || !state.suppliers?.length}
                        onChange={(event) => handleSelectSupplier(item, event.target.value)}
                        className="min-h-11 w-full rounded-md border border-primary bg-primary px-3 text-center text-sm font-medium text-primary-foreground disabled:opacity-60"
                      >
                        <option value="">
                          {state.loading || state.suppliers === null
                            ? "Loading…"
                            : "Select supplier"}
                        </option>
                        {(state.suppliers ?? []).map((row) => (
                          <option key={row.supplierId} value={row.supplierId}>
                            {row.name}
                            {row.unitPrice ? ` · LKR ${row.unitPrice}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>

                    {item.lines.length ? (
                      <ul className="space-y-2">
                        {item.lines.map((line) => (
                          <li
                            key={line.supplierId}
                            className="flex min-h-11 items-center justify-between gap-3 rounded-md border bg-secondary px-3 py-2 text-sm"
                          >
                            <span className="min-w-0 truncate font-medium">
                              {line.supplierName}
                            </span>
                            <div className="flex shrink-0 items-center gap-3">
                              <span className="tabular-nums">{line.quantity}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveLine(item.workingItemId, line.supplierId)}
                                className="text-xs text-muted-foreground transition-colors duration-150 hover:text-destructive"
                              >
                                Remove
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground sm:pt-7">
                        Supplier and qty appear here.
                      </p>
                    )}
                  </div>

                  {state.error ? (
                    <p role="alert" className="text-sm text-destructive">{state.error}</p>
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
        open={Boolean(dialog)}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
            setApplySupplierId("");
          }
        }}
        supplier={dialog?.supplier ?? null}
        defaultQty={dialog?.defaultQty ?? ""}
        confirmLabel={dialog?.mode === "applyAll" ? "Apply to all" : "Add"}
        onConfirm={handleConfirmQty}
      />
    </div>
  );
}
