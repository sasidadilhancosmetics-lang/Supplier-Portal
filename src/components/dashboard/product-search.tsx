import Form from "next/form"
import Link from "next/link"

import { searchProductActivity } from "@/lib/dashboards/product-search"
import { formatCalendarDate, formatDateTime } from "@/lib/dates"

const label = (status: string) => status.toLowerCase().replaceAll("_", " ")

export async function ProductSearch({ action, query }: { action: "/admin" | "/staff"; query: string | string[] | undefined }) {
  const q = (typeof query === "string" ? query : "").trim().slice(0, 100)
  const result = q ? await searchProductActivity(q) : null
  const detail = result?.detail
  return (
    <section aria-label="Find an item" className="space-y-3">
      <Form action={action} className="flex gap-2">
        <input type="search" name="q" key={q} defaultValue={q} maxLength={100} required aria-label="SKU or barcode" placeholder="Search SKU or barcode" className="min-h-11 w-full max-w-md rounded-md border bg-background px-3 text-sm" />
        <button className="min-h-11 rounded-md border px-4 text-sm">Search</button>
      </Form>
      {result && !result.products.length ? <p className="text-sm text-muted-foreground" role="status">No item has that SKU or barcode.</p> : null}
      {result?.products.length ? (
        <ul>
          {result.products.map((product) => (
            <li key={product.id}>
              <Link href={`${action}?q=${encodeURIComponent(product.sku ?? product.barcode ?? q)}`} className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm">
                <span className="font-medium">{product.name}</span>
                <span className="text-muted-foreground">
                  {product.brand.name} · SKU {product.sku ?? "—"} · Barcode {product.barcode ?? "—"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {detail ? (
        <div className="grid gap-3 lg:grid-cols-3">
          {detail.requests ? (
            <Panel title="Requests" empty="No requests for this item." rows={detail.requests.map((row) => ({
              id: row.id,
              href: `/staff/requests/${row.supplierRequest.id}`,
              title: row.supplierRequest.supplier.name,
              meta: `${label(row.supplierRequest.status)} · asked ${row.quantityRequested.toString()}${row.availabilityOffer ? ` · offered ${row.availabilityOffer.quantityDeclared.toString()} (${label(row.availabilityOffer.status)})` : ""} · ${formatDateTime(row.createdAt)}`,
            }))} />
          ) : null}
          {detail.deliveries ? (
            <Panel title="Pending deliveries" empty="Nothing pending for this item." rows={detail.deliveries.map((row) => ({
              id: row.id,
              href: `/staff/deliveries/${row.delivery.id}`,
              title: row.delivery.purchaseOrder.supplier.name,
              meta: `${row.delivery.purchaseOrder.orderNumber ?? "Order"} · qty ${row.quantityDelivered.toString()} · ${formatCalendarDate(row.delivery.plannedDeliveryAt ?? row.delivery.deliveredAt)}`,
            }))} />
          ) : null}
          {detail.prices ? (
            <Panel title="Supplier prices" empty="No supplier prices yet." rows={detail.prices.map((row) => ({
              id: row.id,
              title: row.supplier,
              meta: `Catalogue ${row.list ?? "—"} · Offer ${row.offer ?? "—"} · Last order ${row.order ?? "—"}`,
            }))} />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

function Panel({ title, empty, rows }: {
  title: string
  empty: string
  rows: { id: string; title: string; meta: string; href?: string }[]
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <h2 className="font-medium">{title}</h2>
      {!rows.length ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      <ul className="max-h-96 divide-y overflow-y-auto">
        {rows.map((row) => {
          const body = (
            <>
              <span className="block text-sm font-medium">{row.title}</span>
              <span className="block text-xs text-muted-foreground">{row.meta}</span>
            </>
          )
          return (
            <li key={row.id} className="py-2">
              {row.href ? <Link href={row.href} prefetch={false} className="block min-h-11">{body}</Link> : body}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
