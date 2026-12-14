import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { PurchaseOrderStatusBadge } from "@/components/staff/purchase-order-status-badge"
import { buttonVariants } from "@/components/ui/button"
import { PORTAL_DISPLAY_TIMEZONE } from "@/lib/dates"
import { isOrderDomainError } from "@/lib/orders/errors"
import { listPurchaseOrdersForStaff } from "@/lib/orders/queries"
import { staffPurchaseOrderNextAction } from "@/lib/orders/status-labels"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Purchase orders",
  description: "Company view of allocated purchase orders.",
}

export const instant = false

type PageProps = {
  searchParams: Promise<{ status?: string; agreedDate?: string; page?: string }>
}

function formatDay(value: Date | null) {
  if (!value) return null
  return new Intl.DateTimeFormat("en-US", {
    timeZone: PORTAL_DISPLAY_TIMEZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(value)
}

function filterHref(args: {
  status?: string | null
  agreedDate?: string | null
  page?: number
}) {
  const params = new URLSearchParams()
  if (args.status) params.set("status", args.status)
  if (args.agreedDate) params.set("agreedDate", args.agreedDate)
  if (args.page && args.page > 1) params.set("page", String(args.page))
  const query = params.toString()
  return query ? `/staff/orders?${query}` : "/staff/orders"
}

async function OrderList({
  searchParams,
}: {
  searchParams: PageProps["searchParams"]
}) {
  const params = await searchParams
  let result: Awaited<ReturnType<typeof listPurchaseOrdersForStaff>> | null =
    null
  let errorMessage: string | null = null

  try {
    result = await listPurchaseOrdersForStaff(params)
  } catch (error) {
    errorMessage = isOrderDomainError(error)
      ? error.message
      : "Unable to load orders."
  }

  if (errorMessage || !result) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMessage ?? "Unable to load orders."}
      </div>
    )
  }

  const statusTabs = [
    { value: "", label: "All" },
    { value: "AWAITING_CONFIRMATION", label: "Awaiting confirmation" },
    { value: "CONFIRMED", label: "Confirmed" },
    { value: "PARTIALLY_DELIVERED", label: "Partially delivered" },
    { value: "PARTIALLY_CANCELLED", label: "Partially cancelled" },
    { value: "DELIVERED", label: "Delivered" },
    { value: "CANCELLED", label: "Cancelled" },
  ] as const
  const activeStatus = result.status ?? ""
  const agreedDate = result.agreedDate ?? ""

  return (
    <div className="flex flex-col gap-6">
      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Order status"
      >
        {statusTabs.map((tab) => {
          const selected = activeStatus === tab.value
          return (
            <Link
              key={tab.label}
              href={filterHref({
                status: tab.value || null,
                agreedDate: agreedDate || null,
              })}
              role="tab"
              aria-selected={selected}
              className={cn(
                buttonVariants({
                  variant: selected ? "default" : "outline",
                  className: "min-h-11",
                }),
              )}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>

      <form
        action="/staff/orders"
        className="flex flex-wrap items-end gap-2"
      >
        {activeStatus ? (
          <input type="hidden" name="status" value={activeStatus} />
        ) : null}
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Agreed delivery date</span>
          <input
            type="date"
            name="agreedDate"
            defaultValue={agreedDate}
            className="min-h-11 rounded-md border bg-background px-3"
          />
        </label>
        <button
          type="submit"
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          Filter by date
        </button>
        {agreedDate ? (
          <Link
            href={filterHref({ status: activeStatus || null })}
            className={cn(buttonVariants({ variant: "ghost", className: "min-h-11" }))}
          >
            Clear date
          </Link>
        ) : null}
      </form>

      {result.items.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
        >
          <p className="text-base font-medium">No purchase orders here</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Allocate from a supplier request with an active reserve to create an
            order. Staff cannot confirm on behalf of suppliers.
          </p>
          <Link
            href="/staff/requests?status=RESPONDED"
            className={cn(
              buttonVariants({ className: "mt-6 min-h-11 justify-center" }),
            )}
          >
            Review responded requests
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {result.items.map((row) => {
            const action = staffPurchaseOrderNextAction(row.status)
            const created = formatDay(row.createdAt)
            const confirmed = formatDay(row.confirmedAt)
            const cancelled = formatDay(row.cancelledAt)
            const orderLabel = row.orderNumber ?? row.id
            return (
              <li key={row.id}>
                <Link
                  href={`/staff/orders/${row.id}`}
                  className="block rounded-xl border bg-card p-4 transition-colors duration-150 hover:border-primary/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 motion-reduce:transition-none"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-base font-semibold tracking-tight">
                          {orderLabel}
                        </p>
                        <PurchaseOrderStatusBadge status={row.status} />
                      </div>
                      <p className="truncate text-sm text-foreground/90">
                        {row.supplier.name}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {row._count.items} item
                        {row._count.items === 1 ? "" : "s"}
                        {created ? ` · Created ${created}` : ""}
                        {confirmed ? ` · Confirmed ${confirmed}` : ""}
                        {cancelled ? ` · Cancelled ${cancelled}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {action.hint}
                      </p>
                    </div>
                    <span
                      className={cn(
                        buttonVariants({
                          variant: action.emphasize ? "default" : "outline",
                          className:
                            "pointer-events-none min-h-11 w-full shrink-0 justify-center sm:w-auto",
                        }),
                      )}
                    >
                      {action.label}
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>
          Page {result.page} of {result.pageCount}
          {" · "}
          {result.total} total
        </p>
        <div className="flex gap-2">
          {result.page > 1 ? (
            <Link
              href={filterHref({
                status: result.status,
                agreedDate: result.agreedDate,
                page: result.page - 1,
              })}
              className={cn(
                buttonVariants({ variant: "outline", className: "min-h-11" }),
              )}
            >
              Previous
            </Link>
          ) : null}
          {result.page < result.pageCount ? (
            <Link
              href={filterHref({
                status: result.status,
                agreedDate: result.agreedDate,
                page: result.page + 1,
              })}
              className={cn(
                buttonVariants({ variant: "outline", className: "min-h-11" }),
              )}
            >
              Next
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export default function StaffOrdersPage({ searchParams }: PageProps) {
  return (
    <div className="flex flex-col gap-8">
      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="relative px-5 py-6 sm:px-8 sm:py-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_55%)]"
          />
          <div className="relative max-w-2xl space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Purchase orders
            </h1>
            <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              Track allocated orders and supplier confirmation. Staff cannot
              confirm on behalf of suppliers.
            </p>
          </div>
        </div>
      </div>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading orders…</p>
        }
      >
        <OrderList searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
