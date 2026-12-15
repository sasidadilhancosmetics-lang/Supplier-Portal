import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { buttonVariants } from "@/components/ui/button"
import { isAuthorizationError } from "@/lib/auth/errors"
import { requireStaffPermission } from "@/lib/auth/guards"
import { prisma } from "@/lib/db"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Price comparison",
  description: "Find an item and compare every supplier's prices.",
}

export const instant = false

type PageProps = { searchParams: Promise<{ q?: string }> }

async function Results({ searchParams }: PageProps) {
  const q = (await searchParams).q?.trim()
  if (!q) {
    return <p className="text-sm text-muted-foreground">Search an item name or SKU.</p>
  }
  let products
  try {
    const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST")
    products = await prisma.product.findMany({
      where: {
        companyId: user.companyId,
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
        ],
      },
      orderBy: { name: "asc" },
      take: 30,
      select: { id: true, name: true, sku: true },
    })
  } catch (error) {
    if (isAuthorizationError(error)) notFound()
    throw error
  }
  if (!products.length) {
    return <p className="text-sm text-muted-foreground">No items match “{q}”.</p>
  }
  return (
    <ul className="flex flex-col gap-2">
      {products.map((p) => (
        <li key={p.id}>
          <Link
            href={`/staff/products/${p.id}/prices`}
            className="flex min-h-11 flex-col rounded-lg border px-4 py-3 hover:border-primary/50"
          >
            <span className="font-medium">{p.name}</span>
            <span className="text-xs text-muted-foreground">{p.sku ?? "No SKU"}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default function PriceComparisonSearchPage({ searchParams }: PageProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Price comparison</h1>
        <p className="text-sm text-muted-foreground">
          Pick an item to see every supplier&apos;s current offer, quote history and past purchase prices.
        </p>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Item or SKU</span>
          <input
            name="q"
            autoFocus
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          />
        </label>
        <button type="submit" className={cn(buttonVariants({ className: "min-h-11" }))}>
          Search
        </button>
      </form>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Searching…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
