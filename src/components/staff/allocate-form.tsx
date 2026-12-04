"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import {
  allocatePurchaseOrderAction,
  type AllocateActionResult,
} from "@/app/staff/orders/actions";
import { ProductPhotoThumb } from "@/components/supplier/product-photo-viewer";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatCalendarDate, formatDateTime } from "@/lib/dates";
import {
  allocatePreviewLineTotal,
  allocatePreviewOrderTotal,
  formatOrderMoney,
} from "@/lib/orders/order-pricing";
import { offerVsRequestLabel } from "@/lib/requests/comparison-state";
import { cn } from "@/lib/utils";
import { quantityUnits } from "@/lib/requests/availability-splits";

type Line = {
  offerId: string;
  requestItemId?: string;
  productId?: string;
  productName: string;
  productSku: string | null;
  productPhoto?: string | null;
  unitOfMeasure?: string | null;
  quantityPlanned: string | null;
  remainingPlan?: string | null;
  quantityDeclared: string;
  quantityRequested?: string;
  splitDate?: string;
  splitQuantity?: string;
  quantityOrderedActive: string;
  availableDate: Date | string | null;
  reserveExpiresAt: Date | string | null;
  status: string;
  remainingAllocatable?: string;
  agreedUnitPrice?: string | null;
  priceAgreementStatus?: string | null;
  priceIsAgreed?: boolean;
};

function rowKey(line: Line) {
  return line.splitDate ? line.offerId + ":" + line.splitDate : line.offerId;
}

/** Suggested qty: what is still needed, capped by what this offer can give. */
function suggestedQty(line: Line) {
  const remaining = Number(line.remainingAllocatable ?? line.quantityDeclared);
  const plan = line.remainingPlan ?? line.quantityPlanned;
  const need = plan == null ? remaining : Math.max(0, Number(plan));
  const value = Math.min(remaining, need);
  return value > 0 ? String(Number(value.toFixed(4))) : "";
}

export function AllocateForm({
  supplierId,
  supplierName,
  requestId,
  lines,
}: {
  supplierId: string;
  supplierName: string;
  requestId: string;
  lines: Line[];
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [qtys, setQtys] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((line) => [rowKey(line), ""])),
  );
  const [state, action, pending] = useActionState(
    allocatePurchaseOrderAction,
    undefined as AllocateActionResult | undefined,
  );

  const needsAbovePlanHint = useMemo(() => {
    const selectedByOffer = new Map<string, bigint>();
    return lines.some((line) => {
      const q = quantityUnits(qtys[rowKey(line)] ?? "") ?? BigInt(0);
      if (q === BigInt(0)) return false;
      const total = (selectedByOffer.get(line.offerId) ?? BigInt(0)) + q;
      selectedByOffer.set(line.offerId, total);
      const ordered = quantityUnits(line.quantityOrderedActive) ?? BigInt(0);
      const requested = quantityUnits(line.quantityRequested ?? line.quantityDeclared) ?? BigInt(0);
      const remPlan = quantityUnits(line.remainingPlan ?? line.quantityPlanned ?? "0") ?? BigInt(0);
      return total > remPlan || total + ordered > requested;
    });
  }, [lines, qtys]);

  const linePreviews = useMemo(() => {
    return new Map(
      lines.map((line) => {
        const total = allocatePreviewLineTotal({
          quantityInput: qtys[rowKey(line)],
          agreedUnitPrice: line.priceIsAgreed ? line.agreedUnitPrice : null,
        });
        return [rowKey(line), total] as const;
      }),
    );
  }, [lines, qtys]);

  const orderTotal = useMemo(() => {
    const total = allocatePreviewOrderTotal([...linePreviews.values()]);
    return total ? formatOrderMoney(total, "LKR") : "—";
  }, [linePreviews]);

  const selectedCount = lines.filter((line) => Number(qtys[rowKey(line)] || 0) > 0).length;
  const agreedLines = lines.filter((line) => line.priceIsAgreed);
  const blockedCount = lines.length - agreedLines.length;
  const showApproval = needsAbovePlanHint || (state && !state.ok && state.code === "ABOVE_PLAN_REQUIRED");

  const handleFillNeeded = () => {
    setQtys((prev) => {
      const next = { ...prev };
      for (const line of agreedLines) next[rowKey(line)] = suggestedQty(line);
      return next;
    });
  };

  return (
    <form action={action} className="flex flex-col gap-5 pb-32">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="supplierId" value={supplierId} />
      <input type="hidden" name="requestId" value={requestId} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {agreedLines.length} of {lines.length} line{lines.length === 1 ? "" : "s"} ready to order from {supplierName}.
          {" Only lines with a qty are ordered — leave a line blank to buy it from another supplier."}
          {blockedCount > 0 ? " Lines with a price in negotiation can't be ordered until the supplier answers." : ""}
        </p>
        {agreedLines.length > 0 ? (
          <button
            type="button"
            onClick={handleFillNeeded}
            disabled={pending}
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Fill what&apos;s still needed
          </button>
        ) : null}
      </div>

      {state && !state.ok ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {state.message}
        </div>
      ) : null}

      <ul className="flex flex-col gap-3">
        {lines.map((line) => {
          const key = rowKey(line);
          const total = linePreviews.get(key);
          const unit = line.unitOfMeasure ? ` ${line.unitOfMeasure}` : "";
          const requested = line.quantityRequested != null ? Number(line.quantityRequested) : null;
          const diff = requested === null ? null : offerVsRequestLabel(requested, Number(line.quantityDeclared));
          const stillNeeded = line.remainingPlan ?? line.quantityPlanned;
          return (
            <li
              key={key}
              className={cn("rounded-xl border bg-card p-4", !line.priceIsAgreed && "border-warning/40")}
            >
              <input type="hidden" name="availabilityOfferId" value={line.offerId} />
              <input type="hidden" name="splitDate" value={line.splitDate ?? ""} />
              <input type="hidden" name="allocationRowKey" value={key} />
              <input type="hidden" name="requestItemId" value={line.requestItemId ?? ""} />

              <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                <div className="flex min-w-0 flex-1 gap-3">
                  <ProductPhotoThumb url={line.productPhoto} alt={line.productName} />
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold leading-snug [overflow-wrap:anywhere]">
                          {line.productName}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {line.productSku ?? "—"}
                          {line.splitDate ? ` · delivery ${formatCalendarDate(line.availableDate)}` : ""}
                        </p>
                      </div>
                      {line.priceIsAgreed && line.agreedUnitPrice && line.priceAgreementStatus === "QUOTED" ? (
                        <Link
                          href={`/staff/offers/${line.offerId}/negotiate`}
                          className="inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-medium hover:bg-muted"
                        >
                          {line.agreedUnitPrice} LKR · offered · Negotiate
                        </Link>
                      ) : line.priceIsAgreed && line.agreedUnitPrice ? (
                        <Badge variant="success">{line.agreedUnitPrice} LKR · agreed</Badge>
                      ) : (
                        <Link
                          href={`/staff/offers/${line.offerId}/negotiate`}
                          className="inline-flex min-h-8 items-center rounded-full border border-warning/50 px-3 text-xs font-medium text-warning hover:bg-warning/10"
                        >
                          Price in negotiation
                        </Link>
                      )}
                    </div>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted-foreground">Still needed</dt>
                        <dd className="font-medium tabular-nums text-primary">
                          {stillNeeded ?? "—"}
                          {unit}
                        </dd>
                        {line.quantityPlanned ? (
                          <dd className="text-xs text-muted-foreground">of {line.quantityPlanned} planned</dd>
                        ) : null}
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Can order</dt>
                        <dd className="font-medium tabular-nums">{line.remainingAllocatable ?? "—"}</dd>
                        <dd className="text-xs text-muted-foreground">
                          {line.splitQuantity
                            ? `${line.splitQuantity} on this date · ${line.quantityDeclared} total`
                            : `Offered ${line.quantityDeclared} · asked ${line.quantityRequested ?? "—"}`}
                        </dd>
                        {diff ? (
                          <dd className={cn("text-xs", diff.startsWith("+") ? "text-primary" : "text-muted-foreground")}>
                            {diff}
                          </dd>
                        ) : null}
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Delivery</dt>
                        <dd className="text-muted-foreground">{formatCalendarDate(line.availableDate) || "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Held until</dt>
                        <dd className="text-muted-foreground" title={formatDateTime(line.reserveExpiresAt)}>
                          {formatCalendarDate(line.reserveExpiresAt) || "—"}
                        </dd>
                        {Number(line.quantityOrderedActive) > 0 ? (
                          <dd className="text-xs text-muted-foreground">Already ordered {line.quantityOrderedActive}</dd>
                        ) : null}
                      </div>
                    </dl>
                  </div>
                </div>

                <div className="flex items-end gap-3 border-t pt-3 lg:w-56 lg:flex-col lg:items-stretch lg:border-s lg:border-t-0 lg:ps-4 lg:pt-0">
                  <label className="flex flex-1 flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">Order qty</span>
                    <input
                      name={"quantity:" + key}
                      inputMode="decimal"
                      value={qtys[key] ?? ""}
                      placeholder={line.priceIsAgreed && suggestedQty(line) ? `Blank = skip · need ${suggestedQty(line)}` : "Blank = skip"}
                      onChange={(e) => setQtys((prev) => ({ ...prev, [key]: e.target.value }))}
                      disabled={pending || !line.priceIsAgreed}
                      className="min-h-11 w-full rounded-lg border bg-background px-3 text-base tabular-nums disabled:opacity-50"
                      aria-label={`Quantity for ${line.productName}${line.splitDate ? " on " + line.splitDate : ""}`}
                    />
                  </label>
                  <p className="min-w-24 pb-3 text-right text-sm tabular-nums lg:pb-0">
                    {total ? formatOrderMoney(total, "LKR") : "—"}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-2">
            <p className="text-sm">
              <span className="font-medium tabular-nums">{selectedCount}</span> line{selectedCount === 1 ? "" : "s"} · Est.{" "}
              <span className="font-semibold tabular-nums">{orderTotal}</span>
              <span className="ms-2 text-xs text-muted-foreground">Final total is recalculated on create.</span>
            </p>
            {showApproval ? (
              <fieldset className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <legend className="sr-only">Approve extra quantity</legend>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="abovePlanAcknowledged" className="size-4" />
                  Approve ordering above need/request
                </label>
                <input
                  name="abovePlanReason"
                  placeholder="Reason"
                  aria-label="Reason for ordering extra"
                  className="min-h-11 rounded-lg border bg-background px-3 text-sm sm:w-64"
                />
              </fieldset>
            ) : null}
          </div>
          {lines.length > 1 && selectedCount < lines.length ? (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="closeSkipped" className="size-4" />
              Tell {supplierName} the blank items were not selected
            </label>
          ) : null}
          <button
            type="submit"
            disabled={pending || selectedCount === 0}
            aria-busy={pending || undefined}
            className={cn(buttonVariants({ className: "min-h-11 justify-center sm:min-w-52" }))}
          >
            {pending
              ? "Creating order…"
              : selectedCount > 0
                ? `Create purchase order (${selectedCount} of ${lines.length} item${lines.length === 1 ? "" : "s"})`
                : "Create purchase order"}
          </button>
        </div>
      </div>
    </form>
  );
}
