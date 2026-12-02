"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useState } from "react";

import type { RecentSupplierRow } from "@/app/staff/osf/actions";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime } from "@/lib/dates";
import { formatCataloguePrice } from "@/lib/supplier/catalogue-price-format";
import { cn } from "@/lib/utils";

export function OsfSupplierQtyDialog({
  open,
  onOpenChange,
  supplier,
  defaultQty,
  confirmLabel = "Confirm",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier: RecentSupplierRow | null;
  defaultQty: string;
  confirmLabel?: string;
  onConfirm: (quantity: string) => void;
}) {
  const [qty, setQty] = useState(defaultQty);

  useEffect(() => {
    if (open) setQty(defaultQty);
  }, [open, defaultQty, supplier?.supplierId]);

  if (!supplier) return null;

  const priceLabel =
    supplier.source === "catalogue" && supplier.unitPrice
      ? formatCataloguePrice({ unitPrice: supplier.unitPrice, moq: supplier.moq })
      : "No catalogue price yet";

  const handleConfirm = () => {
    const quantity = qty.trim();
    if (!quantity) return;
    onConfirm(quantity);
    onOpenChange(false);
  };

  return (
    <Dialog.Root modal open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
        <Dialog.Popup className="fixed inset-x-4 top-1/2 z-50 w-auto max-w-md -translate-y-1/2 rounded-xl border bg-card p-4 shadow-lg sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:p-5">
          <Dialog.Title className="text-base font-semibold [overflow-wrap:anywhere]">
            {supplier.name}
          </Dialog.Title>
          <div className="mt-3 space-y-1 text-sm">
            <p>
              <span className="text-muted-foreground">Recent price: </span>
              <span className="font-medium tabular-nums">{priceLabel}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Price date: </span>
              <span className="tabular-nums">
                {supplier.pricedAt ? formatDateTime(supplier.pricedAt) : "—"}
              </span>
            </p>
            {supplier.cosmoSupplierCode ? (
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {supplier.cosmoSupplierCode}
              </p>
            ) : null}
          </div>

          <label className="mt-4 grid gap-1 text-sm">
            Qty
            <input
              autoFocus
              inputMode="decimal"
              value={qty}
              onChange={(event) => setQty(event.target.value)}
              className="min-h-11 w-full rounded-md border bg-background px-3"
            />
          </label>

          <div className="mt-4 flex flex-wrap gap-2">
            <Dialog.Close
              className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
            >
              Cancel
            </Dialog.Close>
            <button
              type="button"
              disabled={!qty.trim()}
              onClick={handleConfirm}
              className={cn(buttonVariants({ className: "min-h-11 flex-1" }))}
            >
              {confirmLabel}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
