"use client"

import { useState } from "react"

/** Type-ahead brand filter: suggests names, submits the matching brandId. */
export function OsfBrandFilter({
  brands,
  defaultBrandId,
}: {
  brands: { id: string; name: string }[]
  defaultBrandId: string
}) {
  const [text, setText] = useState(brands.find((b) => b.id === defaultBrandId)?.name ?? "")
  const match = brands.find((b) => b.name.toLowerCase() === text.trim().toLowerCase())

  return (
    <label className="grid gap-1 text-sm">
      Brand
      <input
        list="osf-brand-options"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="All brands — type to search"
        autoComplete="off"
        className="min-h-11 rounded-md border bg-background px-3"
      />
      <datalist id="osf-brand-options">
        {brands.map((brand) => (
          <option key={brand.id} value={brand.name} />
        ))}
      </datalist>
      <input type="hidden" name="brandId" value={match?.id ?? ""} />
    </label>
  )
}
