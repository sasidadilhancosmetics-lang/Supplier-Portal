import { formatDateTime } from "@/lib/dates"
import { listSupplierPriceChanges } from "@/lib/supplier/company-catalogue"

export async function SupplierPriceChanges({ supplierId }: { supplierId: string }) {
  const changes = await listSupplierPriceChanges(supplierId)
  return (
    <section className="space-y-3" aria-labelledby="price-changes">
      <h2 id="price-changes" className="text-lg font-medium">Price changes</h2>
      {!changes.length ? (
        <p className="text-sm text-muted-foreground">This supplier has not changed any price yet.</p>
      ) : (
        <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border px-3">
          {changes.map((change) => (
            <li key={change.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="font-medium">{change.name}</p>
                <p className="text-muted-foreground">
                  {change.sku ?? "No SKU"} · {change.source} · {formatDateTime(change.at)}
                </p>
              </div>
              <p className="tabular-nums">
                <span className="text-muted-foreground">LKR {change.oldPrice}</span>
                {" → "}
                <span className="font-semibold">LKR {change.price}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
