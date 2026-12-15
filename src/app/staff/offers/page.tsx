import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { buttonVariants } from "@/components/ui/button"
import { isAuthorizationError } from "@/lib/auth/errors"
import { requireStaffPermission } from "@/lib/auth/guards"
import { loadCompanyPriceActionItems } from "@/lib/dashboards/price-actions"
import { isProductOfferDomainError } from "@/lib/product-offers/errors"
import { listCompanyProductOffers } from "@/lib/product-offers/queries"
import { productOfferStatusLabel } from "@/lib/product-offers/status-labels"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Supplier Offers",
  description: "Review supplier product offers and price replies.",
}

export const instant = false

type PageProps = {
  searchParams: Promise<{ tab?: string; status?: string; page?: string }>
}

function inboxHref(args: {
  tab?: string | null
  status?: string | null
  page?: number
}) {
  const params = new URLSearchParams()
  if (args.tab && args.tab !== "inbox") params.set("tab", args.tab)
  if (args.status) params.set("status", args.status)
  if (args.page && args.page > 1) params.set("page", String(args.page))
  const query = params.toString()
  return query ? `/staff/offers?${query}` : "/staff/offers"
}

async function ProductOfferInbox({
  searchParams,
}: {
  searchParams: PageProps["searchParams"]
}) {
  const params = await searchParams
  let result: Awaited<ReturnType<typeof listCompanyProductOffers>> | null = null
  let errorMessage: string | null = null
  try {
    result = await listCompanyProductOffers({
      status: params.status,
      page: params.page ? Number(params.page) : 1,
    })
  } catch (error) {
    errorMessage = isProductOfferDomainError(error)
      ? error.message
      : "Unable to load supplier offers."
  }

  if (errorMessage || !result) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMessage ?? "Unable to load supplier offers."}
      </div>
    )
  }

  const statusTabs = [
    { value: "", label: "All" },
    { value: "SUBMITTED", label: "Waiting" },
    { value: "ACCEPTED", label: "Accepted" },
    { value: "CONVERTED_TO_ORDER", label: "Ordered" },
    { value: "STAFF_NOT_INTERESTED", label: "Rejected" },
  ] as const
  const activeStatus = result.status ?? ""

  return (
    <div className="flex flex-col gap-6">
      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Product offer status"
      >
        {statusTabs.map((tab) => {
          const selected = activeStatus === tab.value
          return (
            <Link
              key={tab.label}
              href={inboxHref({ status: tab.value || null })}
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

      {!result.items.length ? (
        <div
          role="status"
          className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
        >
          <p className="text-base font-medium">No product offers here</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            When a supplier sends catalogue or new-item offers, they appear here
            for Accept or Reject.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {result.items.map((row) => (
            <li key={row.id}>
              <Link
                href={`/staff/offers/${row.id}`}
                className="block rounded-xl border bg-card p-4 transition-colors duration-150 hover:border-primary/50"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-base font-semibold">
                      {row.supplierName}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {productOfferStatusLabel(row.status)} · {row.itemCount}{" "}
                      item{row.itemCount === 1 ? "" : "s"}
                      {row.orderNumber ? ` · ${row.orderNumber}` : ""}
                    </p>
                  </div>
                  <span
                    className={cn(
                      buttonVariants({
                        className:
                          "pointer-events-none min-h-11 w-full justify-center sm:w-auto",
                      }),
                    )}
                  >
                    Review
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

async function PriceRepliesList() {
  let confirmed: Awaited<
    ReturnType<typeof loadCompanyPriceActionItems>
  >["confirmedForReview"] = []
  let revised: Awaited<
    ReturnType<typeof loadCompanyPriceActionItems>
  >["revisedAwaitingDecision"] = []
  let errorMessage: string | null = null

  try {
    const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST")
    const result = await loadCompanyPriceActionItems(user.companyId, {
      limit: 40,
    })
    confirmed = result.confirmedForReview
    revised = result.revisedAwaitingDecision
  } catch (error) {
    errorMessage = isAuthorizationError(error)
      ? "You do not have permission to view price replies."
      : "Unable to load price replies."
  }

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMessage}
      </div>
    )
  }

  if (!confirmed.length && !revised.length) {
    return (
      <div
        role="status"
        className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
      >
        <p className="text-base font-medium">No price replies waiting</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Confirmed and revised prices on company requests show here.
        </p>
        <Link
          href="/staff/requests?status=RESPONDED"
          className={cn(
            buttonVariants({ className: "mt-6 min-h-11 justify-center" }),
          )}
        >
          Open responded requests
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {revised.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-medium">Need decision</h2>
          <ul className="flex flex-col gap-3">
            {revised.map((row) => (
              <li key={row.id}>
                <Link
                  href={row.hrefReview}
                  className="block rounded-xl border bg-card p-4 transition-colors duration-150 hover:border-primary/50"
                >
                  <p className="font-semibold">
                    {row.supplierName} · {row.productName}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Revised {row.unitPrice} {row.currencyCode}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {confirmed.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-medium">Confirmed prices</h2>
          <ul className="flex flex-col gap-3">
            {confirmed.map((row) => (
              <li key={row.id}>
                <Link
                  href={row.hrefReview}
                  className="block rounded-xl border bg-card p-4 transition-colors duration-150 hover:border-primary/50"
                >
                  <p className="font-semibold">
                    {row.supplierName} · {row.productName}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {row.unitPrice} {row.currencyCode}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

export default async function StaffSupplierOffersPage({
  searchParams,
}: PageProps) {
  const params = await searchParams
  const tab = params.tab === "prices" ? "prices" : "inbox"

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
              Supplier Offers
            </h1>
            <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              Product offers suppliers send you. Accept creates a purchase order.
              Price replies on your company requests stay under Price replies.
            </p>
          </div>
        </div>
      </div>

      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Offers section"
      >
        <Link
          href={inboxHref({ tab: "inbox", status: params.status })}
          role="tab"
          aria-selected={tab === "inbox"}
          className={cn(
            buttonVariants({
              variant: tab === "inbox" ? "default" : "outline",
              className: "min-h-11",
            }),
          )}
        >
          Product offers
        </Link>
        <Link
          href={inboxHref({ tab: "prices" })}
          role="tab"
          aria-selected={tab === "prices"}
          className={cn(
            buttonVariants({
              variant: tab === "prices" ? "default" : "outline",
              className: "min-h-11",
            }),
          )}
        >
          Price replies
        </Link>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading offers…</p>
        }
      >
        {tab === "prices" ? (
          <PriceRepliesList />
        ) : (
          <ProductOfferInbox searchParams={searchParams} />
        )}
      </Suspense>
    </div>
  )
}
