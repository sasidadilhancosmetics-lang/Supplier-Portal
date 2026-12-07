import Link from "next/link"

import { saveBrandItemAccessAction } from "@/app/admin/suppliers/catalogue-actions"
import { listBrandItemAccess } from "@/lib/supplier/catalogue-admin"

export async function SupplierBrandItems({ supplierId, brandId }: { supplierId: string; brandId: string }) {
  const { brands, items } = await listBrandItemAccess(supplierId, brandId)
  const base = `/admin/suppliers/${encodeURIComponent(supplierId)}`
  return (
    <section id="items" className="space-y-3">
      <h2 className="text-lg font-medium">Items this supplier supplies</h2>
      <p className="text-sm text-muted-foreground">
        Open a brand and untick the items this supplier does not supply. Unticked items are hidden
        from them and cannot be requested from them.
      </p>
      {!brands.length ? <p className="text-sm text-muted-foreground">Assign a brand first.</p> : null}
      <ul className="divide-y rounded-lg border px-3">
        {brands.map((brand) => {
          const open = brand.id === brandId
          return (
            <li key={brand.id} className="py-1">
              <Link
                href={open ? `${base}#items` : `${base}?brand=${encodeURIComponent(brand.id)}#items`}
                aria-expanded={open}
                className="flex min-h-11 items-center justify-between gap-2 font-medium"
              >
                {brand.name}
                <span aria-hidden>{open ? "▴" : "▾"}</span>
              </Link>
              {open ? (
                <form key={brand.id} action={saveBrandItemAccessAction} className="space-y-2 pb-3">
                  <input type="hidden" name="supplierId" value={supplierId} />
                  <input type="hidden" name="brandId" value={brand.id} />
                  <ul className="max-h-96 overflow-y-auto">
                    {items.map((item) => (
                      <li key={item.id}>
                        <input type="hidden" name="listed" value={item.id} />
                        <label className="flex min-h-11 items-center gap-3 text-sm [overflow-wrap:anywhere]">
                          <input type="checkbox" name="allowed" value={item.id} defaultChecked={item.allowed} className="size-5 shrink-0" />
                          <span className="min-w-0">
                            {item.name}
                            <span className="text-muted-foreground"> · {item.sku ?? "No SKU"}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <button className="min-h-11 rounded-md border px-3 text-sm">Save items</button>
                </form>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
