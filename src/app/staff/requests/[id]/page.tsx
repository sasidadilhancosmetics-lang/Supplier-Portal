import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { CancelledNotice } from "@/components/orders/cancelled-notice"
import { SupplierRequestStatusBadge } from "@/components/staff/supplier-request-status-badge"
import { WithdrawRequestButton } from "@/components/staff/withdraw-request-button"
import { ProductPhotoThumb } from "@/components/supplier/product-photo-viewer"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { isAuthorizationError } from "@/lib/auth/errors"
import { canStaffPermission } from "@/lib/auth/guards"
import { formatCalendarDate, formatDateTime } from "@/lib/dates"
import { isOrderablePriceStatus } from "@/lib/pricing/status"
import { getCompanySupplierRequest } from "@/lib/requests/company-queries"
import {
  offerVsRequestLabel,
  supplierResponseState,
  supplierResponseStateLabel,
  type SupplierResponseState,
} from "@/lib/requests/comparison-state"
import { isRequestDomainError } from "@/lib/requests/errors"
import { cn } from "@/lib/utils"

import { isAwaitingSupplierReply } from "@/lib/requests/status-labels"

export const instant = false

type PageProps = { params: Promise<{ id: string }> }

export const metadata: Metadata = { title: "Request review" }


const stateBadge: Record<SupplierResponseState, "default" | "success" | "warning" | "outline" | "secondary"> = {
  ORDERED: "success",
  OFFERED: "default",
  NO_RESPONSE: "warning",
  NOT_AVAILABLE: "secondary",
  EXPIRED: "secondary",
  NOT_SELECTED: "outline",
  CLOSED: "outline",
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "primary" | "warning" }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums",
          tone === "primary" && value > 0 && "text-primary",
          tone === "warning" && value > 0 && "text-warning",
        )}
      >
        {value}
      </p>
    </div>
  )
}

export default async function CompanyRequestDetailPage({ params }: PageProps) {
  const { id } = await params
  let request
  try {
    request = await getCompanySupplierRequest(id)
  } catch (error) {
    if (
      (isRequestDomainError(error) && error.code === "NOT_FOUND") ||
      (isAuthorizationError(error) && error.code === "FORBIDDEN")
    ) {
      notFound()
    }
    throw error
  }

  const [canAllocate, canWithdraw] = await Promise.all([
    canStaffPermission("ALLOCATE_ORDER"),
    canStaffPermission("SEND_SUPPLIER_REQUEST"),
  ])

  const lines = request.lines.map((line) => {
    const offer = line.offer
    const agreed = Boolean(offer?.priceAgreement && isOrderablePriceStatus(offer.priceAgreement.status))
    const state = supplierResponseState({
      requestStatus: request.status,
      offerStatus: offer?.status ?? null,
      notSelected: Boolean(offer?.notSelected),
      quantityOrderedActive: offer ? Number(offer.quantityOrderedActive) : 0,
      reserveLive: line.reserveValid,
    })
    const declared =
      offer && offer.status !== "NOT_AVAILABLE" && offer.status !== "DRAFT" ? Number(offer.quantityDeclared) : null
    return { line, offer, agreed, state, declared }
  })

  const closed = request.status === "CLOSED" || request.status === "CANCELLED"
  const allocatable = lines.filter(({ line }) => line.reserveValid && Number(line.remainingAllocatable) > 0)
  const needsPrice = allocatable.filter(({ agreed }) => !agreed).length
  const noResponse = lines.filter(({ state }) => state === "NO_RESPONSE").length
  const answered = lines.length - noResponse
  const supplierCount = request.requirement._count.supplierRequests
  const allocateHref = `/staff/orders/allocate?requestId=${request.id}`
  const compareHref = `/staff/requests/compare/${request.requirement.id}?from=${request.id}`

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="relative px-5 py-6 sm:px-8 sm:py-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_55%)]"
          />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 max-w-2xl space-y-2">
              <p className="text-sm text-muted-foreground">{request.brand.name}</p>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{request.supplier.name}</h1>
                <SupplierRequestStatusBadge status={request.status} />
              </div>
              <p className="text-sm text-muted-foreground">
                {`Ref ${request.reference} · `}
                Sent {formatDateTime(request.sentAt)}
                {isAwaitingSupplierReply(request.status) && request.responseDeadline ? ` · Reply due ${formatDateTime(request.responseDeadline)}` : ""}
                {request.expectedDeliveryAt ? ` · Expected delivery ${formatCalendarDate(request.expectedDeliveryAt)}` : ""}
                {request.respondedAt ? ` · Answered ${formatDateTime(request.respondedAt)}` : ""}
              </p>
              {request.purchaseOrders.length ? (
                <p className="text-sm text-muted-foreground">
                  Orders:{" "}
                  {request.purchaseOrders.map((po, i) => (
                    <span key={po.id}>
                      {i ? ", " : ""}
                      <Link href={`/staff/orders/${po.id}`} className="underline underline-offset-4">
                        {po.orderNumber ?? po.id}
                      </Link>
                    </span>
                  ))}
                </p>
              ) : null}
              {closed ? (
                <p className="text-sm text-muted-foreground">
                  {request.cancelReason ?? "Closed"} — the supplier can no longer reply.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-start gap-2">
              {canAllocate && supplierCount > 1 ? (
                <Link
                  href={compareHref}
                  className={cn(buttonVariants({ variant: allocatable.length ? "outline" : "default", className: "min-h-11" }))}
                >
                  Compare {supplierCount} suppliers
                </Link>
              ) : null}
              {canAllocate && allocatable.length > 0 ? (
                <Link href={allocateHref} className={cn(buttonVariants({ className: "min-h-11" }))}>
                  Order from {request.supplier.name}
                </Link>
              ) : null}
              {canWithdraw && !closed && noResponse > 0 ? (
                <WithdrawRequestButton supplierRequestId={request.id} supplierName={request.supplier.name} />
              ) : null}
              <Link href="/staff/requests" className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}>
                Back
              </Link>
            </div>
          </div>
        </div>
      </div>

      {request.purchaseOrders
        .filter((po) => po.status === "CANCELLED" || po.status === "PARTIALLY_CANCELLED")
        .map((po) => (
          <Link key={po.id} href={`/staff/orders/${po.id}`} className="block">
            <CancelledNotice
              title={`${po.orderNumber ?? po.id} ${po.status === "CANCELLED" ? "cancelled" : "partially cancelled"}`}
              reason={po.cancelReason}
            />
          </Link>
        ))}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Items" value={lines.length} />
        <Stat label="Answered" value={answered} />
        <Stat label="Ready to order" value={allocatable.length - needsPrice} tone="primary" />
        <Stat label="Price in negotiation" value={needsPrice} tone="warning" />
      </div>

      {canAllocate && !closed && allocatable.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
          Nothing to order yet. Ordering needs a submitted offer that is still held (reserve not expired).
        </p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {lines.map(({ line, offer, agreed, state, declared }) => {
          const diff = offerVsRequestLabel(Number(line.quantityRequested), declared)
          const unit = line.product.unitOfMeasure ? ` ${line.product.unitOfMeasure}` : ""
          const price = offer?.priceAgreement?.unitPrice ?? offer?.unitPrice ?? null
          const muted = state === "NOT_SELECTED" || state === "CLOSED" || state === "NOT_AVAILABLE"
          return (
            <li key={line.id} className={cn("rounded-xl border bg-card p-4", muted && "opacity-70")}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <ProductPhotoThumb url={line.product.photo} alt={line.product.name} />
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold leading-snug [overflow-wrap:anywhere]">
                        {line.product.name}
                      </h2>
                      <p className="text-xs text-muted-foreground">{line.product.sku ?? "—"}</p>
                    </div>
                    <Badge variant={stateBadge[state]}>{supplierResponseStateLabel(state)}</Badge>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-muted-foreground">Asked</dt>
                      <dd className="font-medium tabular-nums">{line.quantityRequested}{unit}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Offered</dt>
                      <dd className="font-medium tabular-nums">
                        {state === "NOT_AVAILABLE" ? "Not available" : declared ?? "—"}
                      </dd>
                      {diff && state !== "NOT_AVAILABLE" ? (
                        <dd className={cn("text-xs", diff.startsWith("+") ? "text-primary" : "text-muted-foreground")}>
                          {diff}
                        </dd>
                      ) : null}
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Unit price</dt>
                      <dd className="font-medium tabular-nums">{price ? `${price} LKR` : "—"}</dd>
                      {offer?.cashPrice ? (
                        <dd className="text-xs tabular-nums text-muted-foreground">Cash price {offer.cashPrice} LKR</dd>
                      ) : null}
                      {price && offer?.id ? (
                        agreed ? (
                          <dd className="text-xs text-muted-foreground">
                            {offer.priceAgreement?.status === "QUOTED" ? (
                              <Link href={`/staff/offers/${offer.id}/negotiate`} className="underline underline-offset-4">
                                Offered · Negotiate
                              </Link>
                            ) : (
                              "Agreed"
                            )}
                          </dd>
                        ) : (
                          <dd>
                            <Link
                              href={`/staff/offers/${offer.id}/negotiate`}
                              className="text-xs text-warning underline underline-offset-4"
                            >
                              In negotiation
                            </Link>
                          </dd>
                        )
                      ) : null}
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Delivery</dt>
                      <dd className="text-muted-foreground">
                        {offer?.splits.length ? (
                          <ul>
                            {offer.splits.map((split) => (
                              <li key={split.date} className="tabular-nums">
                                {split.quantity} · {formatCalendarDate(split.date)}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          formatCalendarDate(offer?.availableDate ?? null) || "—"
                        )}
                      </dd>
                      {line.reserveValid ? (
                        <dd className="text-xs text-muted-foreground" title={formatDateTime(offer?.reserveExpiresAt ?? null)}>
                          Held until {formatCalendarDate(offer?.reserveExpiresAt ?? null)}
                        </dd>
                      ) : null}
                    </div>
                  </dl>

                  {Number(offer?.quantityOrderedActive ?? 0) > 0 || offer?.notes ? (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {Number(offer?.quantityOrderedActive ?? 0) > 0 ? (
                        <span>
                          Ordered {offer!.quantityOrderedActive} · {line.remainingAllocatable} still available
                        </span>
                      ) : null}
                      {offer?.notes ? <span>Note: {offer.notes}</span> : null}
                    </div>
                  ) : null}

                  <Link
                    href={`/staff/products/${line.product.id}/prices`}
                    className="inline-block text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  >
                    Price history
                  </Link>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
