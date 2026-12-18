"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";

import {
  allocateFromComparisonAction,
  closeNotSelectedOffersAction,
  withdrawSupplierRequestAction,
  type CompareAllocateResult,
} from "@/app/staff/requests/actions";
import { ProductPhotoThumb } from "@/components/supplier/product-photo-viewer";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatCalendarDate, formatDateTime } from "@/lib/dates";
import {
  allocatePreviewLineTotal,
  allocatePreviewOrderTotal,
  formatOrderMoney,
} from "@/lib/orders/order-pricing";
import type { ComparisonSupplierRow } from "@/lib/requests/comparison";
import {
  offerVsRequestLabel,
  supplierResponseStateLabel,
  type SupplierResponseState,
} from "@/lib/requests/comparison-state";
import { cn } from "@/lib/utils";

type ComparisonItem = {
  requirementItemId: string;
  product: { id: string; name: string; sku: string | null; unitOfMeasure: string | null; photo: string | null };
  quantityPlanned: string;
  netOrdered: string;
  remainingPlan: string;
  suppliers: ComparisonSupplierRow[];
};

type ComparisonRequest = {
  id: string;
  status: string;
  responseDeadline: Date | null;
  deadlinePassed: boolean;
  noResponseCount: number;
  itemCount: number;
  supplier: { id: string; name: string };
};

const stateBadge: Record<SupplierResponseState, "default" | "success" | "warning" | "outline" | "secondary" | "destructive"> = {
  ORDERED: "success",
  OFFERED: "default",
  NO_RESPONSE: "warning",
  NOT_AVAILABLE: "secondary",
  EXPIRED: "secondary",
  NOT_SELECTED: "outline",
  CLOSED: "outline",
};

/** Rows staff can still close as "not selected". */
function isClosable(row: ComparisonSupplierRow) {
  return (
    row.offerId !== null &&
    Number(row.quantityOrderedActive) === 0 &&
    (row.state === "OFFERED" || row.state === "EXPIRED" || row.state === "NO_RESPONSE")
  );
}

function canOrder(row: ComparisonSupplierRow) {
  return row.state === "OFFERED" || (row.state === "ORDERED" && Number(row.remainingAllocatable) > 0);
}

export function SupplierComparisonBoard({
  items,
  requests,
}: {
  items: ComparisonItem[];
  requests: ComparisonRequest[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [qtys, setQtys] = useState<Record<string, string>>({});
  // Request items where staff accepted the supplier's cash price.
  const [cash, setCash] = useState<Set<string>>(new Set());
  // One stable idempotency key per supplier until its order succeeds.
  const keysRef = useRef<Record<string, string>>({});
  const [approve, setApprove] = useState(false);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [result, setResult] = useState<CompareAllocateResult | null>(null);

  const rowsById = useMemo(() => {
    const map = new Map<string, { item: ComparisonItem; row: ComparisonSupplierRow }>();
    for (const item of items) for (const row of item.suppliers) map.set(row.requestItemId, { item, row });
    return map;
  }, [items]);

  const selection = useMemo(() => {
    const lines: { item: ComparisonItem; row: ComparisonSupplierRow; quantity: string }[] = [];
    for (const [id, value] of Object.entries(qtys)) {
      const quantity = value.trim();
      const entry = rowsById.get(id);
      if (!entry || !quantity || Number(quantity) <= 0) continue;
      lines.push({ ...entry, quantity });
    }
    return lines;
  }, [qtys, rowsById]);

  const needsApproval = useMemo(() => {
    const byItem = new Map<string, number>();
    for (const line of selection) {
      if (Number(line.quantity) + Number(line.row.quantityOrderedActive) > Number(line.row.quantityRequested)) return true;
      if (line.row.otherRequest) continue // its own request's plan is checked on the server
      byItem.set(line.item.requirementItemId, (byItem.get(line.item.requirementItemId) ?? 0) + Number(line.quantity));
    }
    return items.some((item) => (byItem.get(item.requirementItemId) ?? 0) > Number(item.remainingPlan));
  }, [selection, items]);

  const total = useMemo(() => {
    const totals = selection.map((line) =>
      allocatePreviewLineTotal({ quantityInput: line.quantity, agreedUnitPrice: cash.has(line.row.requestItemId) && line.row.cashPrice ? line.row.cashPrice : line.row.unitPrice }),
    );
    const sum = allocatePreviewOrderTotal(totals);
    return sum ? formatOrderMoney(sum, "LKR") : "—";
  }, [selection, cash]);

  const supplierCount = new Set(selection.map((line) => line.row.supplier.id)).size;

  const handleClose = (ids: string[]) => {
    setNotice(null);
    startTransition(async () => {
      const response = await closeNotSelectedOffersAction(ids);
      setNotice({ tone: response.ok ? "ok" : "error", text: response.message });
      if (response.ok) router.refresh();
    });
  };

  const handleWithdraw = (request: ComparisonRequest) => {
    if (!window.confirm(`Withdraw the request to ${request.supplier.name}? They will be told no reply is needed.`)) return;
    setNotice(null);
    startTransition(async () => {
      const response = await withdrawSupplierRequestAction(request.id);
      setNotice({ tone: response.ok ? "ok" : "error", text: response.message });
      if (response.ok) router.refresh();
    });
  };

  const handleCreateOrders = () => {
    setNotice(null);
    setResult(null);
    if (!selection.length) {
      setNotice({ tone: "error", text: "Enter a qty for at least one supplier." });
      return;
    }
    if (needsApproval && (!approve || !reason.trim())) {
      setNotice({ tone: "error", text: "This is more than the need or the request. Tick approve and give a reason." });
      return;
    }
    const groups = new Map<string, { supplierId: string; supplierName: string; idempotencyKey: string; lines: { availabilityOfferId: string; quantity: string }[] }>();
    for (const line of selection) {
      const supplierId = line.row.supplier.id;
      // One stable key per supplier for this screen, so a double click replays instead of duplicating.
      const keys = keysRef.current;
      keys[supplierId] ??= crypto.randomUUID();
      const group = groups.get(supplierId) ?? {
        supplierId,
        supplierName: line.row.supplier.name,
        idempotencyKey: keys[supplierId],
        lines: [],
      };
      group.lines.push({
        availabilityOfferId: line.row.offerId!,
        quantity: line.quantity,
        ...(cash.has(line.row.requestItemId) && line.row.cashPrice ? { useCashPrice: true } : {}),
      });
      groups.set(supplierId, group);
    }
    startTransition(async () => {
      const response = await allocateFromComparisonAction({
        groups: [...groups.values()],
        abovePlan: needsApproval ? { acknowledged: true, reason: reason.trim() } : undefined,
      });
      setResult(response);
      if (response.created.length) {
        // Fresh keys for the next order from this screen.
        for (const created of response.created) delete keysRef.current[created.supplierId];
        setQtys({});
        setCash(new Set());
        setApprove(false);
        setReason("");
        router.refresh();
      }
    });
  };

  return (
    <div className="flex flex-col gap-6 pb-40">
      {/* Who answered */}
      <section className="rounded-xl border bg-card p-4" aria-labelledby="compare-suppliers-heading">
        <h2 id="compare-suppliers-heading" className="text-sm font-medium">Suppliers asked</h2>
        <ul className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {requests.map((request) => {
            const closed = request.status === "CLOSED" || request.status === "CANCELLED";
            const waiting = request.noResponseCount > 0 && !closed;
            return (
              <li key={request.id} className="flex min-h-11 items-center gap-3 rounded-lg bg-secondary px-3 py-2 text-sm">
                <Link href={`/staff/requests/${request.id}`} className="font-medium underline-offset-4 hover:underline">
                  {request.supplier.name}
                </Link>
                {closed ? (
                  <Badge variant="outline">Closed</Badge>
                ) : waiting ? (
                  <Badge variant="warning">
                    {request.noResponseCount === request.itemCount ? "No response" : `${request.noResponseCount} unanswered`}
                    {request.deadlinePassed ? " · deadline passed" : ""}
                  </Badge>
                ) : (
                  <Badge variant="success">Answered</Badge>
                )}
                {waiting ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleWithdraw(request)}
                    className="text-xs text-muted-foreground underline underline-offset-4 transition-colors duration-150 hover:text-destructive"
                  >
                    Withdraw
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "rounded-xl border px-4 py-3 text-sm",
            notice.tone === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-primary/40 bg-primary/10",
          )}
        >
          {notice.text}
        </p>
      ) : null}

      {result ? (
        <div role="status" className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
          {result.created.map((po) => (
            <p key={po.purchaseOrderId}>
              Created{" "}
              <Link href={`/staff/orders/${po.purchaseOrderId}`} className="font-medium underline underline-offset-4">
                {po.orderNumber}
              </Link>{" "}
              for {po.supplierName}.
            </p>
          ))}
          {result.failed.map((fail) => (
            <p key={fail.supplierId} className="text-destructive">
              {fail.supplierName}: {fail.message}
            </p>
          ))}
          {result.created.length && items.some((item) => item.suppliers.some(isClosable)) ? (
            <p className="text-muted-foreground">
              Done ordering? Use “Close other offers” on each item to let the other suppliers know.
            </p>
          ) : null}
        </div>
      ) : null}

      <ul className="flex flex-col gap-4">
        {items.map((item) => {
          const closable = item.suppliers.filter(isClosable);
          const hasOrder = item.suppliers.some((row) => row.state === "ORDERED");
          const covered = Number(item.remainingPlan) <= 0;
          const unit = item.product.unitOfMeasure ? ` ${item.product.unitOfMeasure}` : "";
          return (
            <li key={item.requirementItemId} className="rounded-xl border bg-card">
              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
                <ProductPhotoThumb url={item.product.photo} alt={item.product.name} />
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold leading-snug [overflow-wrap:anywhere]">{item.product.name}</h3>
                      <p className="text-xs text-muted-foreground">{item.product.sku ?? "—"}</p>
                    </div>
                    {covered ? <Badge variant="success">Need covered</Badge> : null}
                  </div>
                  <dl className="grid grid-cols-3 gap-3 text-sm sm:max-w-md">
                    <div>
                      <dt className="text-xs text-muted-foreground">Need</dt>
                      <dd className="font-medium tabular-nums">{item.quantityPlanned}{unit}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Ordered</dt>
                      <dd className="font-medium tabular-nums">{item.netOrdered}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Still to cover</dt>
                      <dd className={cn("font-medium tabular-nums", !covered && "text-primary")}>{item.remainingPlan}</dd>
                    </div>
                  </dl>
                </div>
              </div>

              <ul className="divide-y border-t">
                {item.suppliers.map((row) => {
                  const diff = offerVsRequestLabel(
                    Number(row.quantityRequested),
                    row.quantityDeclared === null ? null : Number(row.quantityDeclared),
                  );
                  const orderable = canOrder(row);
                  const qtyAllowed = orderable && row.priceIsAgreed && !row.hasSplits;
                  const muted = row.state === "NOT_SELECTED" || row.state === "CLOSED" || row.state === "NOT_AVAILABLE";
                  return (
                    <li
                      key={row.requestItemId}
                      className={cn(
                        "grid gap-3 px-4 py-3 text-sm sm:grid-cols-[minmax(9rem,1.3fr)_1fr_1fr_1fr_auto] sm:items-center",
                        muted && "opacity-60",
                      )}
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{row.supplier.name}</span>
                        <Badge variant={stateBadge[row.state]}>{supplierResponseStateLabel(row.state)}</Badge>
                        {row.otherRequest ? <Badge variant="outline">Other request</Badge> : null}
                      </div>

                      <div>
                        <p className="text-xs text-muted-foreground sm:hidden">Offered</p>
                        <p className="tabular-nums">
                          {row.quantityDeclared ?? "—"}
                          <span className="text-muted-foreground"> / asked {row.quantityRequested}</span>
                        </p>
                        {diff && row.state !== "NOT_AVAILABLE" ? (
                          <p className={cn("text-xs", diff.startsWith("+") ? "text-primary" : "text-muted-foreground")}>{diff}</p>
                        ) : null}
                        {Number(row.quantityOrderedActive) > 0 ? (
                          <p className="text-xs text-muted-foreground">Ordered {row.quantityOrderedActive}</p>
                        ) : null}
                      </div>

                      <div>
                        <p className="text-xs text-muted-foreground sm:hidden">Price</p>
                        {row.unitPrice ? (
                          <p className="flex flex-wrap items-center gap-1.5 tabular-nums">
                            <span className="font-medium">{row.unitPrice} LKR</span>
                            {row.isLowestPrice ? <Badge variant="success">Lowest</Badge> : null}
                          </p>
                        ) : (
                          <p className="text-muted-foreground">—</p>
                        )}
                        {row.cashPrice ? (
                          <p className="text-xs tabular-nums text-muted-foreground">Cash price {row.cashPrice} LKR</p>
                        ) : null}
                        {row.unitPrice && !row.priceIsAgreed && row.offerId && orderable ? (
                          <Link
                            href={`/staff/offers/${row.offerId}/negotiate`}
                            className="text-xs text-warning underline underline-offset-4"
                          >
                            In negotiation
                          </Link>
                        ) : row.priceIsAgreed && row.priceAgreementStatus === "QUOTED" && row.offerId ? (
                          <Link
                            href={`/staff/offers/${row.offerId}/negotiate`}
                            className="text-xs text-muted-foreground underline underline-offset-4"
                          >
                            Offered · Negotiate
                          </Link>
                        ) : row.priceIsAgreed ? (
                          <p className="text-xs text-muted-foreground">Agreed</p>
                        ) : null}
                      </div>

                      <div className="text-muted-foreground">
                        <p className="text-xs sm:hidden">Delivery</p>
                        {row.splits.length ? (
                          <ul>
                            {row.splits.map((split) => (
                              <li key={split.date} className="tabular-nums">{split.quantity} · {formatCalendarDate(split.date)}</li>
                            ))}
                          </ul>
                        ) : (
                          <p>{formatCalendarDate(row.availableDate) || "—"}</p>
                        )}
                        {row.state === "OFFERED" && row.reserveExpiresAt ? (
                          <p className="text-xs" title={formatDateTime(row.reserveExpiresAt)}>
                            Held until {formatCalendarDate(row.reserveExpiresAt)}
                          </p>
                        ) : null}
                      </div>

                      <div className="sm:w-32">
                        {qtyAllowed ? (
                          <label className="flex flex-col gap-1">
                            <span className="text-xs text-muted-foreground">Order qty (max {row.remainingAllocatable})</span>
                            <input
                              inputMode="decimal"
                              value={qtys[row.requestItemId] ?? ""}
                              placeholder={String(Math.min(Number(row.remainingAllocatable), Math.max(0, Number(item.remainingPlan))) || "")}
                              onChange={(event) =>
                                setQtys((prev) => ({ ...prev, [row.requestItemId]: event.target.value }))
                              }
                              disabled={pending}
                              aria-label={`Order qty from ${row.supplier.name} for ${item.product.name}`}
                              className="min-h-11 w-full rounded-lg border bg-background px-3 text-sm tabular-nums"
                            />
                          </label>
                        ) : orderable && row.hasSplits ? (
                          <Link
                            href={`/staff/orders/allocate?requestId=${row.supplierRequestId}`}
                            className="text-xs underline underline-offset-4"
                          >
                            Several dates — order here
                          </Link>
                        ) : null}
                        {qtyAllowed && row.cashPrice ? (
                          <label className="mt-1 flex items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              checked={cash.has(row.requestItemId)}
                              disabled={pending}
                              onChange={(event) =>
                                setCash((prev) => {
                                  const next = new Set(prev)
                                  if (event.target.checked) next.add(row.requestItemId)
                                  else next.delete(row.requestItemId)
                                  return next
                                })
                              }
                              className="size-4"
                            />
                            Order at cash price
                          </label>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {closable.length ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
                  <p className="text-xs text-muted-foreground">
                    {hasOrder
                      ? "Ordered what you need? Let the other suppliers know."
                      : "Not using these offers? Close them and let the suppliers know."}
                  </p>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleClose(closable.map((row) => row.requestItemId))}
                    className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
                  >
                    Close {closable.length}{hasOrder ? " other" : ""} offer{closable.length === 1 ? "" : "s"}
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* Order bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-2">
            <p className="text-sm">
              <span className="font-medium tabular-nums">{selection.length}</span> line{selection.length === 1 ? "" : "s"} ·{" "}
              <span className="font-medium tabular-nums">{supplierCount}</span> supplier{supplierCount === 1 ? "" : "s"} · Est.{" "}
              <span className="font-semibold tabular-nums">{total}</span>
            </p>
            {needsApproval ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} className="size-4" />
                  Approve ordering above need/request
                </label>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason"
                  aria-label="Reason for ordering extra"
                  className="min-h-11 rounded-lg border bg-background px-3 text-sm sm:w-64"
                />
              </div>
            ) : null}
          </div>
          <button
            type="button"
            disabled={pending || !selection.length}
            aria-busy={pending || undefined}
            onClick={handleCreateOrders}
            className={cn(buttonVariants({ className: "min-h-11 justify-center sm:min-w-52" }))}
          >
            {pending ? "Working…" : supplierCount > 1 ? `Create ${supplierCount} purchase orders` : "Create purchase order"}
          </button>
        </div>
      </div>
    </div>
  );
}
