"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import {
  loadRecentSuppliersAction,
  sendOsfBoardAllocationAction,
  type RecentSupplierRow,
} from "@/app/staff/osf/actions";
import { OsfBoardAddButton } from "@/components/staff/osf-board-bucket";
import { OsfSupplierQtyDialog } from "@/components/staff/osf-supplier-qty-dialog";
import { ProductPhoto } from "@/components/staff/product-photo";
import { buttonVariants } from "@/components/ui/button";
import { formatCataloguePrice } from "@/lib/supplier/catalogue-price-format";
import { cn } from "@/lib/utils";

const priceLabels = [
  ["standard", "Standard"],
  ["ogf", "OGF"],
  ["gcc", "GCC"],
  ["discount", "Discount"],
  ["compareAt", "Compare-at"],
] as const;

const actionButtonClass =
  "h-11 min-h-11 w-full justify-center px-3 text-center text-xs leading-tight transition-colors duration-150 sm:text-sm";

export type OsfBoardCardItem = {
  id: string;
  sku: string;
  name: string;
  brandName: string;
  productId: string | null;
  erp1Priority: string | null;
  erp2Priority: string | null;
  reorderQty: string;
  rop: string | null;
  stockOnHand: string | null;
  coverageLabel: string;
  photo: string | null;
  prices: Partial<Record<(typeof priceLabels)[number][0], string | null>>;
};

export function OsfBoardCard({ item }: { item: OsfBoardCardItem }) {
  const [pending, startTransition] = useTransition();
  const [suppliers, setSuppliers] = useState<RecentSupplierRow[] | null>(null);
  const [selectValue, setSelectValue] = useState("");
  const [dialogSupplier, setDialogSupplier] = useState<RecentSupplierRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingLine, setPendingLine] = useState<{
    supplier: RecentSupplierRow;
    quantity: string;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const priority = [item.erp1Priority, item.erp2Priority].filter(Boolean).join(" / ");
  const prices = priceLabels.filter(([key]) => item.prices[key] != null);

  const ensureSuppliers = (onReady?: (rows: RecentSupplierRow[]) => void) => {
    if (suppliers) {
      onReady?.(suppliers);
      return;
    }
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await loadRecentSuppliersAction(item.sku);
      if (!result.ok || !result.suppliers) {
        setError(result.error ?? "Unable to load suppliers.");
        return;
      }
      setSuppliers(result.suppliers);
      onReady?.(result.suppliers);
    });
  };

  const handleOpenSupplierPicker = () => {
    ensureSuppliers();
  };

  const handleSelectSupplier = (supplierId: string) => {
    setSelectValue("");
    if (!supplierId || !suppliers) return;
    const supplier = suppliers.find((row) => row.supplierId === supplierId);
    if (!supplier) return;
    setDialogSupplier(supplier);
    setDialogOpen(true);
  };

  const handleConfirmQty = (quantity: string) => {
    if (!dialogSupplier) return;
    setPendingLine({ supplier: dialogSupplier, quantity });
    setMessage(null);
    setError(null);
  };

  const handleSend = () => {
    if (!pendingLine) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await sendOsfBoardAllocationAction({
        workingItemId: item.id,
        supplierId: pendingLine.supplier.supplierId,
        quantity: pendingLine.quantity,
      });
      if (!result.ok) {
        setError(result.error ?? "Unable to send request.");
        return;
      }
      setMessage(`Sent ${result.requestCount ?? 1} supplier request(s).`);
      setPendingLine(null);
    });
  };

  return (
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="relative border-b bg-muted/40">
        <ProductPhoto url={item.photo ?? undefined} alt={item.name} variant="hero" />
        <span className="absolute end-2 top-2 max-w-[70%] truncate rounded-md bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground">
          {item.sku}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="min-h-[4.25rem] min-w-0 space-y-1">
          <h2 className="line-clamp-2 text-sm font-semibold leading-snug [overflow-wrap:anywhere]">
            {item.name}
          </h2>
          <p className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {item.brandName} · {item.sku}
            {priority ? ` · Priority ${priority}` : ""}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div className="text-left">
            <dt className="text-xs text-muted-foreground">Reorder qty</dt>
            <dd className="tabular-nums font-medium">{item.reorderQty}</dd>
          </div>
          <div className="text-right">
            <dt className="text-xs text-muted-foreground">ROP</dt>
            <dd className="tabular-nums font-medium">{item.rop ?? "—"}</dd>
          </div>
          <div className="text-left">
            <dt className="text-xs text-muted-foreground">Stock</dt>
            <dd className="tabular-nums font-medium">{item.stockOnHand ?? "—"}</dd>
          </div>
          <div className="text-right">
            <dt className="text-xs text-muted-foreground">Coverage</dt>
            <dd className="tabular-nums font-medium">{item.coverageLabel}</dd>
          </div>
        </dl>

        {prices.length ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            {prices.map(([key, label], index) => (
              <div
                key={key}
                className={index % 2 === 0 ? "text-left" : "text-right"}
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="tabular-nums">
                  {formatCataloguePrice({ unitPrice: item.prices[key]!, moq: null })}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        <div className="mt-auto space-y-3">
          <Link
            href={`/staff/osf/purchase-history/${encodeURIComponent(item.sku)}`}
            className={cn(
              buttonVariants({
                variant: "outline",
                className:
                  "h-11 min-h-11 w-full justify-between px-3 text-sm no-underline transition-colors duration-150",
              }),
            )}
          >
            <span>Purchase history</span>
            <span aria-hidden="true" className="text-muted-foreground">
              →
            </span>
          </Link>

          <div className="grid grid-cols-2 items-start gap-2">
            <button
              type="button"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={handleOpenSupplierPicker}
              className={cn(buttonVariants({ className: actionButtonClass }))}
            >
              {suppliers ? "Select supplier" : "Load suppliers"}
            </button>
            <OsfBoardAddButton
              item={{
                workingItemId: item.id,
                sku: item.sku,
                name: item.name,
                brandName: item.brandName,
                reorderQty: item.reorderQty,
                productId: item.productId,
              }}
            />
          </div>

          {suppliers?.length ? (
            <label className="grid gap-1 text-sm">
              <span className="sr-only">Choose supplier</span>
              <select
                value={selectValue}
                disabled={pending}
                onChange={(event) => handleSelectSupplier(event.target.value)}
                className="min-h-11 w-full rounded-md border border-primary bg-primary px-3 text-sm font-medium text-primary-foreground"
              >
                <option value="">Select supplier</option>
                {suppliers.map((row) => (
                  <option key={row.supplierId} value={row.supplierId}>
                    {row.name}
                    {row.unitPrice ? ` · LKR ${row.unitPrice}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {pendingLine ? (
            <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border bg-secondary px-3 py-2 text-sm">
              <span className="min-w-0 truncate font-medium">{pendingLine.supplier.name}</span>
              <span className="shrink-0 tabular-nums">{pendingLine.quantity}</span>
            </div>
          ) : null}

          {pendingLine ? (
            <button
              type="button"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={handleSend}
              className={cn(buttonVariants({ className: actionButtonClass }))}
            >
              Send request
            </button>
          ) : null}

          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}

          {suppliers && !suppliers.length ? (
            <p className="text-sm text-muted-foreground" role="status">
              No active registered suppliers yet. Approve a supplier on Admin → Suppliers, then try again.
            </p>
          ) : null}
        </div>
      </div>

      <OsfSupplierQtyDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        supplier={dialogSupplier}
        defaultQty={item.reorderQty}
        confirmLabel="Save qty"
        onConfirm={handleConfirmQty}
      />
    </article>
  );
}
