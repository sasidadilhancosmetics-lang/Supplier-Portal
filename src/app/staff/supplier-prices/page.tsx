import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { buttonVariants } from "@/components/ui/button"
import { isAuthorizationError } from "@/lib/auth/errors"
import { formatDateTime } from "@/lib/dates"
import { listSupplierCataloguePrices } from "@/lib/suppliers/price-list"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Supplier prices",
  description: "Latest prices suppliers entered for their items.",
}

export const instant = false

type PageProps = { searchParams: Promise<{ supplier?: string; q?: string }> }

async function PriceTable({ searchParams }: PageProps) {
  const params = await searchParams
  let data
  try {
    data = await listSupplierCataloguePrices({ supplierId: params.supplier, q: params.q })
  } catch (error) {
    if (isAuthorizationError(error)) notFound()
    throw error
  }

  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Supplier</span>
          <select
            name="supplier"
            defaultValue={params.supplier ?? ""}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="">All suppliers</option>
            {data.suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Item or SKU</span>
          <input
            name="q"
            defaultValue={params.q ?? ""}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          />
        </label>
        <button type="submit" className={cn(buttonVariants({ className: "min-h-11" }))}>
          Filter
        </button>
      </form>

      <div className="overflow-x-auto rounded-lg border">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-3 py-3 font-medium">Supplier</th>
              <th className="px-3 py-3 font-medium">Item</th>
              <th className="px-3 py-3 font-medium">SKU</th>
              <th className="px-3 py-3 font-medium">Unit price</th>
              <th className="px-3 py-3 font-medium">MOQ</th>
              <th className="px-3 py-3 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="px-3 py-3 font-medium">{row.supplier.name}</td>
                <td className="px-3 py-3">{row.product.name}</td>
                <td className="px-3 py-3">{row.product.sku ?? "—"}</td>
                <td className="px-3 py-3 tabular-nums">
                  {row.unitPrice.toString()} {row.currencyCode}
                  {row.unitOfMeasure ? ` / ${row.unitOfMeasure}` : ""}
                </td>
                <td className="px-3 py-3 tabular-nums">{row.moq?.toString() ?? "—"}</td>
                <td className="px-3 py-3">{formatDateTime(row.createdAt)}</td>
              </tr>
            ))}
            {data.rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-muted-foreground">
                  No supplier prices found.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {data.truncated ? (
        <p className="text-sm text-muted-foreground">
          Showing the first 300 rows. Filter by supplier or item to narrow down.
        </p>
      ) : null}
    </div>
  )
}

export default function SupplierPricesPage({ searchParams }: PageProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Supplier prices</h1>
        <p className="text-sm text-muted-foreground">
          Latest price each supplier entered for their items.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading prices…</p>}>
        <PriceTable searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
