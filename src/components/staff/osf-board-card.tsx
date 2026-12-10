"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  loadRecentSuppliersAction,
  type RecentSupplierRow,
} from "@/app/staff/osf/actions";
import { useOsfBoardBucket } from "@/components/staff/osf-board-bucket";
import { OsfSupplierQtyDialog } from "@/components/staff/osf-supplier-qty-dialog";
import { OsfOrderProgress } from "@/components/staff/osf-order-progress";
import { ProductPhoto } from "@/components/staff/product-photo";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { OsfBoardBucketLine } from "@/lib/osf-board/bucket-storage";
import {
  leftToOrderQty,
  osfOpenRequestBadgeLabel,
  type OsfBoardOpenRequestInfo,
} from "@/lib/osf-board/open-requests-summary";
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
  "h-11 min-h-11 w-full justify-center px-3 text-center text-sm leading-tight transition-colors duration-150";

export type OsfBoardCardItem = {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  brandId: string | null;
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
  openRequest?: OsfBoardOpenRequestInfo | null;
  onOrderQty?: string;
};

export function OsfBoardCard({ item }: { item: OsfBoardCardItem }) {
  const { addItemToBucket, bucket, isInBucket } = useOsfBoardBucket();
  const [pending, startTransition] = useTransition();
  const [suppliers, setSuppliers] = useState<RecentSupplierRow[] | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [dialogSupplier, setDialogSupplier] = useState<RecentSupplierRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const supplierMenuRef = useRef<HTMLDivElement>(null);

  const priority = [item.erp1Priority, item.erp2Priority].filter(Boolean).join(" / ");
  const prices = priceLabels.filter(([key]) => item.prices[key] != null);
  const inBucket = isInBucket(item.id);
  const bucketLines =
    bucket.find((row) => row.workingItemId === item.id)?.lines ?? [];
  const primaryLine = bucketLines[0] ?? null;
  const openRequestLabel = osfOpenRequestBadgeLabel(item.openRequest);

  useEffect(() => {
    if (!listOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target || supplierMenuRef.current?.contains(target)) return;
      setListOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setListOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [listOpen]);

  const handleSupplierClick = () => {
    setError(null);
    setMessage(null);
    if (suppliers) {
      setListOpen((open) => !open);
      return;
    }
    startTransition(async () => {
      const result = await loadRecentSuppliersAction(item.sku);
      if (!result.ok || !result.suppliers) {
        setError(result.error ?? "Unable to load suppliers.");
        return;
      }
      setSuppliers(result.suppliers);
      setListOpen(true);
    });
  };

  const handlePickSupplier = (supplier: RecentSupplierRow) => {
    setListOpen(false);
    setDialogSupplier(supplier);
    setDialogOpen(true);
  };

  const putInBucket = (nextLine: OsfBoardBucketLine | null) => {
    const result = addItemToBucket({
      workingItemId: item.id,
      sku: item.sku,
      name: item.name,
      brandName: item.brandName,
      reorderQty: item.reorderQty,
      productId: item.productId,
      photo: item.photo,
      rop: item.rop,
      stockOnHand: item.stockOnHand,
      priorityLabel: priority || null,
      openRequest: item.openRequest ?? null,
      onOrderQty: item.onOrderQty,
      lines: nextLine ? [nextLine] : [],
    });
    if (!result.ok) {
      setError(result.reason ?? "Unable to add to bucket.");
      return false;
    }
    setMessage(
      nextLine
        ? "Added to bucket with supplier and qty."
        : "Added to bucket. Choose supplier inside the bucket when ready.",
    );
    setError(null);
    return true;
  };

  const handleConfirmQty = (quantity: string) => {
    if (!dialogSupplier) return;
    const nextLine: OsfBoardBucketLine = {
      supplierId: dialogSupplier.supplierId,
      supplierName: dialogSupplier.name,
      quantity,
      unitPrice: dialogSupplier.unitPrice ?? null,
      pricedAt: dialogSupplier.pricedAt ?? null,
    };
    putInBucket(nextLine);
  };

  const handleAdd = () => {
    putInBucket(primaryLine);
  };

  return (
    <article
      className={cn(
        "relative flex h-full min-w-0 flex-col rounded-xl border bg-card shadow-sm",
        listOpen && "z-30",
      )}
    >
      <div className="relative overflow-hidden rounded-t-xl border-b bg-muted/40">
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
          <p className="text-xs font-medium tabular-nums">
            {item.barcode ? `Barcode ${item.barcode}` : <span className="font-normal text-muted-foreground">No barcode</span>}
          </p>
          {openRequestLabel ? (
            <div className="space-y-1 pt-1">
              <Badge variant="warning">{openRequestLabel}</Badge>
              <p className="text-xs text-muted-foreground">
                Another request can still be sent.
              </p>
            </div>
          ) : null}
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

        <OsfOrderProgress
          reorderQty={item.reorderQty}
          requestedQty={item.openRequest?.requestedQty}
          onOrderQty={item.onOrderQty}
        />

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

          <div className="grid grid-cols-2 gap-2">
            <div ref={supplierMenuRef} className="relative">
              <button
                type="button"
                disabled={pending}
                aria-busy={pending || undefined}
                aria-expanded={listOpen}
                aria-haspopup="listbox"
                onClick={handleSupplierClick}
                className={cn(buttonVariants({ className: actionButtonClass }))}
              >
                Supplier
              </button>

              {listOpen ? (
                <div className="absolute start-0 top-[calc(100%+0.25rem)] z-50 w-[min(18rem,calc(100vw-2rem))] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg">
                  {suppliers?.length ? (
                    <ul
                      className="max-h-60 overflow-y-auto"
                      role="listbox"
                      aria-label="Allowed suppliers"
                    >
                      {suppliers.map((row, index) => (
                        <li
                          key={row.supplierId}
                          className={cn(index > 0 && "border-t border-border/60")}
                        >
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => handlePickSupplier(row)}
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
                  ) : (
                    <p className="px-3 py-3 text-sm text-muted-foreground" role="status">
                      No suppliers are allowed for this brand yet. Assign the brand under Admin →
                      Suppliers (or enable All Brands), then try again.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={handleAdd}
              aria-pressed={inBucket}
              className={cn(buttonVariants({ className: actionButtonClass }))}
            >
              {inBucket ? "Added" : "ADD"}
            </button>
          </div>

          {bucketLines.length ? (
            <ul className="space-y-2">
              {bucketLines.map((line) => (
                <li
                  key={line.supplierId}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-md border bg-secondary px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate font-medium">{line.supplierName}</span>
                  <span className="shrink-0 tabular-nums">{line.quantity}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          {message && inBucket ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}
        </div>
      </div>

      <OsfSupplierQtyDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        supplier={dialogSupplier}
        defaultQty={leftToOrderQty(item.reorderQty, item.onOrderQty)}
        confirmLabel="Add to bucket"
        onConfirm={handleConfirmQty}
      />
    </article>
  );
}
