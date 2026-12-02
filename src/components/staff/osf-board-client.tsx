"use client";

import { useState, useTransition } from "react";

import {
  loadRecentSuppliersAction,
  sendOsfBoardAllocationAction,
  type RecentSupplierRow,
} from "@/app/staff/osf/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function OsfBoardClient({
  workingItemId,
  sku,
  reorderQty,
}: {
  workingItemId: string;
  sku: string;
  reorderQty: string;
  productId: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [suppliers, setSuppliers] = useState<RecentSupplierRow[] | null>(null);
  const [qtyBySupplier, setQtyBySupplier] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLoad = () => {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await loadRecentSuppliersAction(sku);
      if (!result.ok || !result.suppliers) {
        setError(result.error ?? "Unable to load suppliers.");
        return;
      }
      setSuppliers(result.suppliers);
      setQtyBySupplier(Object.fromEntries(result.suppliers.map((row) => [row.supplierId, ""])));
    });
  };

  const handleSend = (supplierId: string) => {
    const quantity = (qtyBySupplier[supplierId] ?? "").trim();
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await sendOsfBoardAllocationAction({
        workingItemId,
        supplierId,
        quantity,
      });
      if (!result.ok) {
        setError(result.error ?? "Unable to send request.");
        return;
      }
      setMessage(`Sent ${result.requestCount ?? 1} supplier request(s).`);
      setQtyBySupplier((prev) => ({ ...prev, [supplierId]: "" }));
    });
  };

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={handleLoad}
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          {suppliers ? "Refresh suppliers" : "Load suppliers"}
        </button>
        <span className="text-sm text-muted-foreground">Reorder qty {reorderQty}</span>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}
      {suppliers && !suppliers.length ? (
        <p className="text-sm text-muted-foreground" role="status">
          No active registered suppliers yet. Approve a supplier on Admin → Suppliers, then try again.
        </p>
      ) : null}
      {suppliers?.length && suppliers.every((row) => row.source === "registered") ? (
        <p className="text-sm text-muted-foreground" role="status">
          No catalogue prices for this SKU yet — showing registered Portal suppliers.
        </p>
      ) : null}
      {suppliers?.length ? (
        <ul className="space-y-2">
          {suppliers.map((row) => (
            <li key={row.supplierId} className="flex flex-wrap items-end gap-3 rounded-md border p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{row.name}</p>
                <p className="text-sm text-muted-foreground">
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
                  value={qtyBySupplier[row.supplierId] ?? ""}
                  onChange={(event) =>
                    setQtyBySupplier((prev) => ({ ...prev, [row.supplierId]: event.target.value }))
                  }
                  className="min-h-11 w-28 rounded-md border bg-background px-3"
                />
              </label>
              <button
                type="button"
                disabled={pending || !(qtyBySupplier[row.supplierId] ?? "").trim()}
                onClick={() => handleSend(row.supplierId)}
                className={cn(buttonVariants({ className: "min-h-11" }))}
              >
                Send request
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
