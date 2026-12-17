import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { SupplierRequestStatusBadge } from "@/components/staff/supplier-request-status-badge"
import { ProductPhotoThumb } from "@/components/supplier/product-photo-viewer"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { formatDateTime } from "@/lib/dates"
import { getBoardSendBatchForCompany } from "@/lib/osf-board/batch-requests"
import {
  supplierResponseState,
  supplierResponseStateLabel,
  type SupplierResponseState,
} from "@/lib/requests/comparison-state"
import { isRequestDomainError } from "@/lib/requests/errors"
import { staffSupplierRequestNextAction, isAwaitingSupplierReply } from "@/lib/requests/status-labels"
import { cn } from "@/lib/utils"

export const instant = false

type PageProps = {
  params: Promise<{ batchId: string }>
  searchParams: Promise<{ supplierId?: string }>
}

export const metadata: Metadata = { title: "Request batch" }

const stateBadge: Record<
  SupplierResponseState,
  "default" | "success" | "warning" | "outline" | "secondary"
> = {
  ORDERED: "success",
  OFFERED: "default",
  NO_RESPONSE: "warning",
  NOT_AVAILABLE: "secondary",
  EXPIRED: "secondary",
  NOT_SELECTED: "outline",
  CLOSED: "outline",
}

export default async function StaffRequestBatchPage({
  params,
  searchParams,
}: PageProps) {
  const { batchId } = await params
  const { supplierId } = await searchParams
  if (!supplierId?.trim()) notFound()

  let batch
  try {
    batch = await getBoardSendBatchForCompany(batchId, supplierId)
  } catch (error) {
    if (isRequestDomainError(error) && error.code === "NOT_FOUND") {
      notFound()
    }
    throw error
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="relative px-5 py-6 sm:px-8 sm:py-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_55%)]"
          />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  {batch.supplier.name}
                </h1>
                <SupplierRequestStatusBadge status={batch.status} />
              </div>
              <p className="text-sm text-muted-foreground">
                {batch.title}
                {" · "}
                {batch.itemCount} item{batch.itemCount === 1 ? "" : "s"}
                {batch.sentAt ? ` · Sent ${formatDateTime(batch.sentAt)}` : ""}
                {isAwaitingSupplierReply(batch.status) && batch.responseDeadline
                  ? ` · Reply due ${formatDateTime(batch.responseDeadline)}`
                  : ""}
              </p>
              <p className="text-sm text-muted-foreground">
                One board send — brands and items below. Open a brand to review
                or allocate.
              </p>
            </div>
            <Link
              href="/staff/requests"
              className={cn(
                buttonVariants({
                  variant: "outline",
                  className: "min-h-11 w-fit shrink-0",
                }),
              )}
            >
              Back
            </Link>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-8">
        {batch.brands.map((request) => {
          const action = staffSupplierRequestNextAction(request.status)
          return (
            <section
              key={request.id}
              className="flex flex-col gap-4 border-t border-border pt-6 first:border-t-0 first:pt-0"
              aria-labelledby={`batch-brand-${request.id}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id={`batch-brand-${request.id}`}
                    className="text-lg font-semibold tracking-tight"
                  >
                    {request.brand.name}
                  </h2>
                  <SupplierRequestStatusBadge status={request.status} />
                </div>
                <Link
                  href={`/staff/requests/${request.id}`}
                  className={cn(
                    buttonVariants({
                      variant: action.emphasize ? "default" : "outline",
                      className: "min-h-11 justify-center",
                    }),
                  )}
                >
                  {action.label}
                </Link>
              </div>

              <ul className="flex flex-col gap-3">
                {request.lines.map((line) => {
                  const offer = line.offer
                  const state = supplierResponseState({
                    requestStatus: request.status,
                    offerStatus: offer?.status ?? null,
                    notSelected: Boolean(offer?.notSelected),
                    quantityOrderedActive: offer
                      ? Number(offer.quantityOrderedActive)
                      : 0,
                    reserveLive: line.reserveValid,
                  })
                  const unit = line.product.unitOfMeasure
                    ? ` ${line.product.unitOfMeasure}`
                    : ""
                  return (
                    <li
                      key={line.id}
                      className="rounded-xl border bg-card p-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                        <ProductPhotoThumb
                          url={line.product.photo}
                          alt={line.product.name}
                        />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-base font-semibold leading-snug [overflow-wrap:anywhere]">
                                {line.product.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {line.product.sku ?? "—"}
                              </p>
                            </div>
                            <Badge variant={stateBadge[state]}>
                              {supplierResponseStateLabel(state)}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            Asked {line.quantityRequested}
                            {unit}
                          </p>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
