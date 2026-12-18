import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { SupplierComparisonBoard } from "@/components/staff/supplier-comparison-board"
import { buttonVariants } from "@/components/ui/button"
import { isAuthorizationError } from "@/lib/auth/errors"
import { getRequirementComparison } from "@/lib/requests/comparison"
import { isRequestDomainError } from "@/lib/requests/errors"
import { cn } from "@/lib/utils"

export const instant = false

export const metadata: Metadata = { title: "Compare suppliers" }

type PageProps = {
  params: Promise<{ requirementId: string }>
  searchParams: Promise<{ from?: string; with?: string }>
}

export default async function CompareSuppliersPage({ params, searchParams }: PageProps) {
  const { requirementId } = await params
  const { from, with: withIds } = await searchParams
  // One send can hold several brands (one requirement each): show them on one board.
  const extraIds = (withIds ?? "")
    .split(",")
    .filter((id) => /^[\w-]{1,64}$/.test(id) && id !== requirementId)
    .slice(0, 20)
  let comparison
  try {
    const parts = await Promise.all([requirementId, ...extraIds].map((id) => getRequirementComparison(id)))
    comparison = {
      ...parts[0],
      brand: { ...parts[0].brand, name: parts.map((part) => part.brand.name).join(" · ") },
      items: parts.flatMap((part) => part.items),
      requests: parts.flatMap((part) => part.requests),
    }
  } catch (error) {
    if (
      (isRequestDomainError(error) && error.code === "NOT_FOUND") ||
      (isAuthorizationError(error) && error.code === "FORBIDDEN")
    ) {
      notFound()
    }
    throw error
  }

  const supplierCount = comparison.requests.length
  const answered = comparison.requests.filter((request) => request.noResponseCount === 0).length
  // Only allow a same-app request page as the back target.
  const backHref = from && /^[\w-]+$/.test(from) ? `/staff/requests/${from}` : "/staff/requests"

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="relative px-5 py-6 sm:px-8 sm:py-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_55%)]"
          />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-sm text-muted-foreground">{comparison.brand.name}</p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Compare suppliers</h1>
              <p className="text-sm leading-6 text-muted-foreground">
                {comparison.items.length} item{comparison.items.length === 1 ? "" : "s"} ·{" "}
                {answered} of {supplierCount} supplier{supplierCount === 1 ? "" : "s"} answered. Enter a qty on one or
                more suppliers to order. Each supplier gets its own purchase order.
              </p>
            </div>
            <Link href={backHref} className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}>
              Back
            </Link>
          </div>
        </div>
      </div>

      <SupplierComparisonBoard items={comparison.items} requests={comparison.requests} />
    </div>
  )
}
