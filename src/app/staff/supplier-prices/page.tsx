import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { buttonVariants } from "@/components/ui/button"
import { isAuthorizationError } from "@/lib/auth/errors"
import { formatDateTime } from "@/lib/dates"
import { listSuppliersWithPrices, listSupplierPriceItems } from "@/lib/suppliers/price-list"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Supplier prices",
  description: "Latest prices each supplier entered for their items.",
}

export const instant = false

type PageProps = { searchParams: Promise<{ supplier?: string; q?: string }> }

async function SupplierCards() {
  let suppliers
  try {
    suppliers = await listSuppliersWithPrices()
  } catch (error) {
    if (isAuthorizationError(error)) notFound()
    throw error
  }
  if (!suppliers.length) {
    return <p className="text-sm text-muted-foreground">No supplier has entered prices yet.</p>
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {suppliers.map((s) => (
        <Link
          key={s.supplierId}
          href={`/staff/supplier-prices?${new URLSearchParams({ supplier: s.supplierId })}`}
          className="flex flex-col gap-1 rounded-xl border bg-card p-4 transition-colors hover:border-primary/50"
        >
          <span className="text-base font-semibold [overflow-wrap:anywhere]">{s.name}</span>
          <span className="text-sm text-muted-foreground">
            {s.items} item{s.items === 1 ? "" : "s"} priced
          </span>
          <span className="text-xs text-muted-foreground">Updated {formatDateTime(s.updatedAt)}</span>
        </Link>
      ))}
    </div>
  )
}

async function SupplierItems({ supplierId, q }: { supplierId: string; q?: string }) {
  let data
  try {
    data = await listSupplierPriceItems({ supplierId, q })
  } catch (error) {
    if (isAuthorizationError(error)) notFound()
    throw error
  }
  if (!data) notFound()

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/staff/supplier-prices"
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          All suppliers
        </Link>
        <h2 className="text-xl font-semibold">{data.supplier.name}</h2>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="supplier" value={data.supplier.id} />
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Item or SKU</span>
          <input
            name="q"
            defaultValue={q ?? ""}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          />
        </label>
        <button type="submit" className={cn(buttonVariants({ className: "min-h-11" }))}>
          Search
        </button>
      </form>

      {data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No priced items found.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((row) => (
            <article key={row.id} className="flex min-w-0 gap-3 rounded-xl border bg-card p-3 sm:p-4">
              <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
                {row.product.photo ? (
                  // Shopify CDN photo via Cosmo mapping; Portal never calls Shopify.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={row.product.photo}
                    alt={row.product.name}
                    width={80}
                    height={80}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="size-full object-contain"
                  />
                ) : (
                  <span className="px-1 text-center text-xs text-muted-foreground">No photo</span>
                )}
              </div>
              <div className="min-w-0 space-y-0.5 [overflow-wrap:anywhere]">
                <h3 className="font-semibold leading-snug">{row.product.name}</h3>
                <p className="text-sm text-muted-foreground">
                  {row.product.brand}
                  {row.product.sku ? ` · ${row.product.sku}` : ""}
                </p>
                <p className="text-base font-semibold tabular-nums">
                  {row.unitPrice} {row.currencyCode}
                  {row.unitOfMeasure ? ` / ${row.unitOfMeasure}` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.moq ? `MOQ ${row.moq} · ` : ""}Updated {formatDateTime(row.createdAt)}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
      {data.truncated ? (
        <p className="text-sm text-muted-foreground">Showing the first 300 items. Search to narrow down.</p>
      ) : null}
    </div>
  )
}

async function Content({ searchParams }: PageProps) {
  const { supplier, q } = await searchParams
  return supplier ? <SupplierItems supplierId={supplier} q={q} /> : <SupplierCards />
}

export default function SupplierPricesPage({ searchParams }: PageProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Supplier prices</h1>
        <p className="text-sm text-muted-foreground">
          Pick a supplier to see the latest price they entered for each of their items.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
