"use client"

import Link from "next/link"
import { useActionState, useState } from "react"

import { saveBrandItemAccessAction } from "@/app/admin/suppliers/catalogue-actions"
import { Button } from "@/components/ui/button"

const searchClass = "min-h-11 w-full rounded-md border bg-background px-3 text-sm"

export function BrandList({ basePath, openId, brands }: {
  basePath: string
  openId: string
  brands: { id: string; name: string; total: number; assigned: number }[]
}) {
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const shown = brands
    .filter((brand) => brand.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.assigned > 0) - Number(a.assigned > 0))
  return (
    <div className="space-y-2">
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search brands" placeholder="Search brands" className={searchClass} />
      {!shown.length ? <p className="text-sm text-muted-foreground">No brands found.</p> : null}
      <ul className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((brand) => (
          <li key={brand.id}>
            <Link
              href={`${basePath}?brand=${encodeURIComponent(brand.id)}#items`}
              aria-current={brand.id === openId ? "true" : undefined}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm aria-[current]:border-primary aria-[current]:bg-muted"
            >
              <span className="min-w-0 truncate font-medium">{brand.name}</span>
              <span className={brand.assigned ? "shrink-0 tabular-nums" : "shrink-0 text-muted-foreground tabular-nums"}>
                {brand.assigned ? `${brand.assigned}/${brand.total}` : brand.total}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function BrandItemsForm({ supplierId, brandId, items }: {
  supplierId: string
  brandId: string
  items: { id: string; name: string; sku: string | null; barcode: string | null; allowed: boolean }[]
}) {
  const [state, save, saving] = useActionState(saveBrandItemAccessAction, {})
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const matches = (item: (typeof items)[number]) =>
    !needle || [item.name, item.sku, item.barcode].some((value) => value?.toLowerCase().includes(needle))
  // Select all / Clear act on the rows the search is showing.
  const tick = (button: HTMLButtonElement, checked: boolean) => {
    button.form?.querySelectorAll<HTMLInputElement>('li:not([hidden]) input[name="allowed"]')
      .forEach((input) => { input.checked = checked })
  }
  return (
    <form action={save} className="space-y-2">
      <input type="hidden" name="supplierId" value={supplierId} />
      <input type="hidden" name="brandId" value={brandId} />
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault() }} aria-label="Search items" placeholder="Search name, SKU or barcode" className={searchClass} />
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={(event) => tick(event.currentTarget, true)}>Select all</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={(event) => tick(event.currentTarget, false)}>Clear</Button>
      </div>
      <ul className="max-h-96 overflow-y-auto rounded-md border px-3">
        {items.map((item) => (
          <li key={item.id} hidden={!matches(item)}>
            <input type="hidden" name="listed" value={item.id} />
            <label className="flex min-h-11 items-center gap-3 text-sm [overflow-wrap:anywhere]">
              <input type="checkbox" name="allowed" value={item.id} defaultChecked={item.allowed} className="size-5 shrink-0" />
              <span className="min-w-0">
                {item.name}
                <span className="block text-muted-foreground">SKU {item.sku ?? "—"} · Barcode {item.barcode ?? "—"}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Button type="submit" disabled={saving} className="min-h-11">{saving ? "Saving…" : "Save items"}</Button>
      {state.message ? <p role={state.error ? "alert" : "status"} className="text-sm">{state.message}</p> : null}
    </form>
  )
}
