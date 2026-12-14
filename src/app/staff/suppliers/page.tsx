import type { Metadata } from "next"
import Link from "next/link"

import { listSuppliersForBrandAssignment } from "@/lib/supplier/catalogue-admin"

export const instant = false

export const metadata: Metadata = { title: "Supplier brands" }

export default async function StaffSuppliersPage() {
  const suppliers = await listSuppliersForBrandAssignment()
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">Supplier brands</h1>
      {!suppliers.length ? <p className="text-sm text-muted-foreground">No active suppliers.</p> : null}
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {suppliers.map((supplier) => (
          <li key={supplier.id}>
            <Link href={`/staff/suppliers/${encodeURIComponent(supplier.id)}`} className="flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium">
              {supplier.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
