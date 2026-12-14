import type { Metadata } from "next"
import Link from "next/link"

import { SupplierBrandItems } from "@/components/admin/supplier-brand-items"

export const instant = false

export const metadata: Metadata = { title: "Supplier brands" }

export default async function StaffSupplierBrandsPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ brand?: string }>
}) {
  const { id } = await params
  const { brand } = await searchParams
  return (
    <div className="flex flex-col gap-4">
      <Link href="/staff/suppliers" className="inline-flex min-h-11 w-fit items-center text-sm underline">Back to suppliers</Link>
      <SupplierBrandItems
        supplierId={id}
        brandId={typeof brand === "string" ? brand.slice(0, 128) : ""}
        basePath={`/staff/suppliers/${encodeURIComponent(id)}`}
      />
    </div>
  )
}
