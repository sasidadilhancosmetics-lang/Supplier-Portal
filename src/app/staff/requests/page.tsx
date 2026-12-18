import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { SupplierRequestStatusBadge } from "@/components/staff/supplier-request-status-badge"
import { buttonVariants } from "@/components/ui/button"
import { PORTAL_DISPLAY_TIMEZONE } from "@/lib/dates"
import { isRequestDomainError } from "@/lib/requests/errors"
import { listCompanySupplierRequests } from "@/lib/requests/company-queries"
import { staffSupplierRequestNextAction, isAwaitingSupplierReply } from "@/lib/requests/status-labels"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Company Requests",
  description: "Requests your company sent to suppliers, and their responses.",
}

export const instant = false

type PageProps = {
  searchParams: Promise<{ status?: string; page?: string; distributed?: string }>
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

function filterHref(args: { status?: string | null; page?: number }) {
  const params = new URLSearchParams()
  if (args.status) params.set("status", args.status)
  if (args.page && args.page > 1) params.set("page", String(args.page))
  const query = params.toString()
  return query ? `/staff/requests?${query}` : "/staff/requests"
}

async function RequestList({
  searchParams,
}: {
  searchParams: PageProps["searchParams"]
}) {
  const params = await searchParams
  let result: Awaited<ReturnType<typeof listCompanySupplierRequests>> | null =
    null
  let errorMessage: string | null = null
  try {
    result = await listCompanySupplierRequests(params)
  } catch (error) {
    errorMessage = isRequestDomainError(error)
      ? error.message
      : "Unable to load requests."
  }

  if (errorMessage || !result) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMessage ?? "Unable to load requests."}
      </div>
    )
  }

  const statusTabs = [
    { value: "", label: "All" },
    { value: "NEW", label: "Waiting" },
    { value: "PARTIALLY_RESPONDED", label: "Partly responded" },
    { value: "RESPONDED", label: "Respond" },
    { value: "CLOSED", label: "Closed" },
    { value: "CANCELLED", label: "Cancelled" },
  ] as const
  const activeStatus = result.status ?? ""

  return (
    <div className="flex flex-col gap-6">
      {params.distributed ? (
        <p
          role="status"
          className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm text-foreground"
        >
          Sent {params.distributed} supplier request(s).
        </p>
      ) : null}

      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Request status"
      >
        {statusTabs.map((tab) => {
          const selected = activeStatus === tab.value
          return (
            <Link
              key={tab.label}
              href={filterHref({ status: tab.value || null })}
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

      {result.items.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
        >
          <p className="text-base font-medium">No company requests here</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Send requests from the OSF board bucket. Supplier replies show on the
            Respond tab so you can review availability and allocate orders.
          </p>
          <Link
            href="/staff/osf"
            className={cn(
              buttonVariants({ className: "mt-6 min-h-11 justify-center" }),
            )}
          >
            Go to OSF board
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {result.items.map((row) => {
            const action = staffSupplierRequestNextAction(row.status)
            // Answered rows go straight to the compare board (price + order in one place).
            const direct =
              row.compareRequirementId && (row.status === "RESPONDED" || row.status === "PARTIALLY_RESPONDED")
            const href = direct ? `/staff/requests/compare/${row.compareRequirementId}` : row.href
            const sent = formatDay(row.sentAt)
            const deadline = formatDay(row.responseDeadline)
            return (
              <li key={row.id} className="flex flex-col gap-2">
                <Link
                  href={href}
                  className="block rounded-xl border bg-card p-4 transition-colors duration-150 hover:border-primary/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 motion-reduce:transition-none"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-base font-semibold tracking-tight">
                          {row.supplier.name}
                        </p>
                        <SupplierRequestStatusBadge status={row.status} />
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {row.reference ? `${row.reference} · ` : ""}
                        {row.brandName}
                        {" · "}
                        {row.itemCount} item{row.itemCount === 1 ? "" : "s"}
                        {sent ? ` · Sent ${sent}` : ""}
                        {isAwaitingSupplierReply(row.status) && deadline ? ` · Reply due ${deadline}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {direct ? "Compare supplier prices and place the order" : action.hint}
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
                      {direct ? "Compare & order" : action.label}
                    </span>
                  </div>
                </Link>
                {direct ? (
                  <Link
                    href={row.href}
                    className="w-fit text-sm text-muted-foreground underline underline-offset-4"
                  >
                    Request details
                  </Link>
                ) : null}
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

export default function StaffRequestsPage({ searchParams }: PageProps) {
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
              Company Requests
            </h1>
            <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              Requests you sent to suppliers. Use Respond to filter replies, then
              Compare & order to see supplier prices and place the PO.
            </p>
          </div>
        </div>
      </div>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading requests…</p>
        }
      >
        <RequestList searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
