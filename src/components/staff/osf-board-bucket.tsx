"use client";

import { Dialog } from "@base-ui/react/dialog";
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

type PageSelectionItem = OsfBoardBucketItem;

type ItemSupplierState = {
  suppliers: RecentSupplierRow[] | null;
  qtyBySupplier: Record<string, string>;
  loading: boolean;
  error: string | null;
};

type BucketContextValue = {
  companyId: string;
  bucket: OsfBoardBucketItem[];
  pageSelected: Set<string>;
  togglePageSelected: (item: PageSelectionItem) => void;
  isPageSelected: (workingItemId: string) => boolean;
  addSelectedToBucket: () => void;
  removeFromBucket: (workingItemId: string) => void;
  clearBucket: () => void;
  openPanel: () => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  pageSelectedCount: number;
};

const BucketContext = createContext<BucketContextValue | null>(null);

function useBucketContext(): BucketContextValue {
  const value = useContext(BucketContext);
  if (!value) {
    throw new Error("OSF board bucket components require OsfBoardBucketProvider.");
  }
  return value;
}

export function OsfBoardBucketProvider({
  companyId,
  children,
}: {
  companyId: string;
  children: ReactNode;
}) {
  const [bucket, setBucket] = useState<OsfBoardBucketItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [pageSelected, setPageSelected] = useState<Map<string, PageSelectionItem>>(new Map());
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    setBucket(readOsfBoardBucket(companyId));
    setHydrated(true);
  }, [companyId]);

  useEffect(() => {
    if (!hydrated) return;
    writeOsfBoardBucket(companyId, bucket);
  }, [bucket, companyId, hydrated]);

  const togglePageSelected = useCallback((item: PageSelectionItem) => {
    setPageSelected((prev) => {
      const next = new Map(prev);
      if (next.has(item.workingItemId)) {
        next.delete(item.workingItemId);
      } else {
        next.set(item.workingItemId, item);
      }
      return next;
    });
  }, []);

  const isPageSelected = useCallback(
    (workingItemId: string) => pageSelected.has(workingItemId),
    [pageSelected],
  );

  const addSelectedToBucket = useCallback(() => {
    const incoming = [...pageSelected.values()];
    if (!incoming.length) return;
    setBucket((prev) => {
      const { items } = mergeOsfBoardBucketItems(prev, incoming);
      return items;
    });
    setPageSelected(new Map());
  }, [pageSelected]);

  const removeFromBucket = useCallback((workingItemId: string) => {
    setBucket((prev) => prev.filter((item) => item.workingItemId !== workingItemId));
  }, []);

  const clearBucket = useCallback(() => {
    setBucket([]);
    clearOsfBoardBucket(companyId);
  }, [companyId]);

  const openPanel = useCallback(() => setPanelOpen(true), []);

  const value = useMemo<BucketContextValue>(
    () => ({
      companyId,
      bucket,
      pageSelected: new Set(pageSelected.keys()),
      togglePageSelected,
      isPageSelected,
      addSelectedToBucket,
      removeFromBucket,
      clearBucket,
      openPanel,
      panelOpen,
      setPanelOpen,
      pageSelectedCount: pageSelected.size,
    }),
    [
      companyId,
      bucket,
      pageSelected,
      togglePageSelected,
      isPageSelected,
      addSelectedToBucket,
      removeFromBucket,
      clearBucket,
      openPanel,
      panelOpen,
    ],
  );

  return (
    <BucketContext.Provider value={value}>
      {children}
      <OsfBoardBucketBar />
      <OsfBoardBucketPanel />
    </BucketContext.Provider>
  );
}

export function OsfBoardBucketCheckbox({ item }: { item: OsfBoardBucketItem }) {
  const { isPageSelected, togglePageSelected } = useBucketContext();
  const checked = isPageSelected(item.workingItemId);
  const inputId = `osf-bucket-${item.workingItemId}`;

  return (
    <label
      htmlFor={inputId}
      className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm"
    >
      <input
        id={inputId}
        type="checkbox"
        checked={checked}
        onChange={() => togglePageSelected(item)}
        className="size-4 shrink-0 accent-[color:var(--primary,#39FF14)]"
      />
      <span>Select</span>
    </label>
  );
}

function OsfBoardBucketBar() {
  const {
    bucket,
    pageSelectedCount,
    addSelectedToBucket,
    openPanel,
  } = useBucketContext();

  if (!pageSelectedCount && !bucket.length) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-sm"
      role="region"
      aria-label="OSF board bucket"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm" role="status">
          {pageSelectedCount
            ? `${pageSelectedCount} selected on this page`
            : null}
          {pageSelectedCount && bucket.length ? " · " : null}
          {bucket.length ? `${bucket.length} in bucket` : null}
        </p>
        {pageSelectedCount ? (
          <button
            type="button"
            onClick={addSelectedToBucket}
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Add to bucket
            {bucket.length >= OSF_BOARD_BUCKET_MAX_ITEMS ? " (full)" : ""}
          </button>
        ) : null}
        <button
          type="button"
          onClick={openPanel}
          disabled={!bucket.length}
          className={cn(buttonVariants({ className: "min-h-11" }))}
        >
          Open bucket{bucket.length ? ` (${bucket.length})` : ""}
        </button>
      </div>
    </div>
  );
}

function emptySupplierState(): ItemSupplierState {
  return { suppliers: null, qtyBySupplier: {}, loading: false, error: null };
}

function OsfBoardBucketPanel() {
  const {
    bucket,
    panelOpen,
    setPanelOpen,
    removeFromBucket,
    clearBucket,
  } = useBucketContext();
  const [pending, startTransition] = useTransition();
  const [supplierState, setSupplierState] = useState<Record<string, ItemSupplierState>>({});
  const [applySupplierId, setApplySupplierId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!panelOpen) return;
    setMessage(null);
    setError(null);
  }, [panelOpen]);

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
    });
  };

  const handleClear = () => {
    clearBucket();
    setSupplierState({});
    setApplySupplierId("");
    setMessage(null);
    setError(null);
    setPanelOpen(false);
  };

  return (
    <Dialog.Root modal open={panelOpen} onOpenChange={setPanelOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
        <Dialog.Popup
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[min(92vh,100%)] flex-col rounded-t-xl border bg-background shadow-lg pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:inset-y-4 sm:inset-x-auto sm:end-4 sm:w-full sm:max-w-lg sm:rounded-xl"
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b px-4 pb-3">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold">
                Request bucket ({bucket.length})
              </Dialog.Title>
              <p className="mt-1 text-xs text-muted-foreground">
                Assign one supplier to all items, or different suppliers per item. Multiple suppliers on one SKU are fine.
              </p>
            </div>
            <Dialog.Close
              aria-label="Close bucket"
              className={cn(buttonVariants({ variant: "outline", className: "min-h-11 shrink-0" }))}
            >
              Close
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}

            {!bucket.length ? (
              <p role="status" className="text-sm text-muted-foreground">
                Bucket is empty. Select items on the board and choose Add to bucket.
              </p>
            ) : (
              <>
                {knownSuppliers.length ? (
                  <div className="space-y-2 rounded-lg border p-3">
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
                      <li key={item.workingItemId} className="space-y-3 rounded-lg border p-3">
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
              </>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap gap-2 border-t px-4 pt-3">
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
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
