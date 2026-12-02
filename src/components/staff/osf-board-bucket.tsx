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
} from "@/lib/osf-board/bucket-storage";
import { cn } from "@/lib/utils";

const BUCKET_HREF = "/staff/osf/bucket";

const actionButtonClass =
  "h-11 min-h-11 w-full justify-center px-3 text-center text-xs leading-tight transition-colors duration-150 sm:text-sm";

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
    <div className="min-w-[5.5rem]">
      <button
        type="button"
        onClick={handleAdd}
        aria-pressed={inBucket}
        className={cn(buttonVariants({ className: actionButtonClass }))}
      >
        {inBucket ? "Added" : "ADD"}
      </button>
      {flash ? (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {flash}
        </p>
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
  const [selectValueByItem, setSelectValueByItem] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<{
    workingItemId: string;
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
                qtyBySupplier: { ...current.qtyBySupplier },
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
    // Intentionally keyed by bucket ids; supplierState reads are for skip-if-loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, bucket.map((item) => item.workingItemId).join("|")]);

  const handleSelectSupplier = (item: OsfBoardBucketItem, supplierId: string) => {
    setSelectValueByItem((prev) => ({ ...prev, [item.workingItemId]: "" }));
    if (!supplierId) return;
    const state = supplierState[item.workingItemId];
    const supplier = state?.suppliers?.find((row) => row.supplierId === supplierId);
    if (!supplier) return;
    setDialog({
      workingItemId: item.workingItemId,
      supplier,
      defaultQty: (state?.qtyBySupplier[supplierId] ?? "").trim() || item.reorderQty,
    });
  };

  const handleConfirmQty = (quantity: string) => {
    if (!dialog) return;
    setSupplierState((prev) => {
      const current = prev[dialog.workingItemId] ?? emptySupplierState();
      return {
        ...prev,
        [dialog.workingItemId]: {
          ...current,
          qtyBySupplier: {
            ...current.qtyBySupplier,
            [dialog.supplier.supplierId]: quantity,
          },
        },
      };
    });
    setDialog(null);
  };

  const handleEditLine = (item: OsfBoardBucketItem, supplierId: string) => {
    const state = supplierState[item.workingItemId];
    const supplier = state?.suppliers?.find((row) => row.supplierId === supplierId);
    if (!supplier) return;
    setDialog({
      workingItemId: item.workingItemId,
      supplier,
      defaultQty: (state?.qtyBySupplier[supplierId] ?? "").trim() || item.reorderQty,
    });
  };

  const handleRemoveLine = (workingItemId: string, supplierId: string) => {
    setSupplierState((prev) => {
      const current = prev[workingItemId] ?? emptySupplierState();
      const qtyBySupplier = { ...current.qtyBySupplier };
      delete qtyBySupplier[supplierId];
      return {
        ...prev,
        [workingItemId]: { ...current, qtyBySupplier },
      };
    });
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
      setError("Choose a supplier and enter qty for at least one item before sending.");
      return;
    }
    if (allocations.length > OSF_BOARD_BUCKET_MAX_ALLOCATIONS) {
      setError(`Too many allocations (max ${OSF_BOARD_BUCKET_MAX_ALLOCATIONS}). Remove some lines.`);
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
      setMessage(`Sent ${result.requestCount ?? allocations.length} supplier request(s).`);
      router.refresh();
    });
  };

  const handleClear = () => {
    clearBucket();
    setSupplierState({});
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
            For each item, select a supplier, enter qty (recent price and date shown), then send. You can add more than one supplier per item.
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
          Bucket is empty. Tap ADD on an OSF board card, then open the bucket again.
        </p>
      ) : (
        <div className="space-y-6">
          <ul className="space-y-4">
            {bucket.map((item) => {
              const state = supplierState[item.workingItemId] ?? emptySupplierState();
              const lines = Object.entries(state.qtyBySupplier).filter(([, qty]) => qty.trim());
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
                      <span className="text-muted-foreground">Select supplier</span>
                      <select
                        value={selectValueByItem[item.workingItemId] ?? ""}
                        disabled={pending || state.loading || !state.suppliers?.length}
                        onChange={(event) => handleSelectSupplier(item, event.target.value)}
                        className="min-h-11 w-full rounded-md border border-primary bg-primary px-3 text-center text-sm font-medium text-primary-foreground disabled:opacity-60"
                      >
                        <option value="">
                          {state.loading || state.suppliers === null
                            ? "Loading suppliers…"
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

                    {lines.length ? (
                      <ul className="space-y-2">
                        {lines.map(([supplierId, quantity]) => {
                          const supplier = state.suppliers?.find((row) => row.supplierId === supplierId);
                          return (
                            <li
                              key={supplierId}
                              className="flex min-h-11 items-center justify-between gap-3 rounded-md border bg-secondary px-3 py-2 text-sm"
                            >
                              <span className="min-w-0 truncate font-medium">
                                {supplier?.name ?? supplierId}
                              </span>
                              <div className="flex shrink-0 items-center gap-3">
                                <span className="tabular-nums">{quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => handleEditLine(item, supplierId)}
                                  className="text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveLine(item.workingItemId, supplierId)}
                                  className="text-xs text-muted-foreground transition-colors duration-150 hover:text-destructive"
                                >
                                  Remove
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground sm:pt-7">
                        Chosen supplier and qty appear here.
                      </p>
                    )}
                  </div>

                  {state.error ? (
                    <p role="alert" className="text-sm text-destructive">{state.error}</p>
                  ) : null}

                  {state.suppliers && !state.suppliers.length ? (
                    <p className="text-sm text-muted-foreground" role="status">
                      No active registered suppliers yet.
                    </p>
                  ) : null}

                  {lines.length && state.suppliers?.length ? (
                    <p className="text-xs text-muted-foreground">
                      Pick another supplier to add a second allocation.
                    </p>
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
          if (!open) setDialog(null);
        }}
        supplier={dialog?.supplier ?? null}
        defaultQty={dialog?.defaultQty ?? ""}
        confirmLabel="Save qty"
        onConfirm={handleConfirmQty}
      />
    </div>
  );
}
