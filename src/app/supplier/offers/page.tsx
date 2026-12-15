import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { isProductOfferDomainError } from "@/lib/product-offers/errors";
import { listSupplierProductOffers } from "@/lib/product-offers/queries";
import { productOfferStatusLabel } from "@/lib/product-offers/status-labels";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Send offer",
  description: "Offers you sent to the company.",
};

export const instant = false;

type PageProps = {
  searchParams: Promise<{ status?: string; page?: string }>;
};

function filterHref(args: { status?: string | null; page?: number }) {
  const params = new URLSearchParams();
  if (args.status) params.set("status", args.status);
  if (args.page && args.page > 1) params.set("page", String(args.page));
  const query = params.toString();
  return query ? `/supplier/offers?${query}` : "/supplier/offers";
}

async function OfferList({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  let result: Awaited<ReturnType<typeof listSupplierProductOffers>> | null =
    null;
  let errorMessage: string | null = null;
  try {
    result = await listSupplierProductOffers({
      status: params.status,
      page: params.page ? Number(params.page) : 1,
    });
  } catch (error) {
    errorMessage = isProductOfferDomainError(error)
      ? error.message
      : "Unable to load offers.";
  }

  if (errorMessage || !result) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMessage ?? "Unable to load offers."}
      </div>
    );
  }

  const tabs = [
    { value: "", label: "All" },
    { value: "SUBMITTED", label: "Waiting" },
    { value: "ACCEPTED", label: "Accepted" },
    { value: "CONVERTED_TO_ORDER", label: "Ordered" },
    { value: "STAFF_NOT_INTERESTED", label: "Rejected" },
  ] as const;
  const active = result.status ?? "";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Offer status">
        {tabs.map((tab) => {
          const selected = active === tab.value;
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
          );
        })}
      </div>

      {!result.items.length ? (
        <div
          role="status"
          className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
        >
          <p className="text-base font-medium">No offers yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Send catalogue items or a new item with photo, qty, price, and
            delivery to the company.
          </p>
          <Link
            href="/supplier/offers/new"
            className={cn(
              buttonVariants({ className: "mt-6 min-h-11 justify-center" }),
            )}
          >
            New offer
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {result.items.map((row) => (
            <li key={row.id}>
              <Link
                href={`/supplier/offers/${row.id}`}
                className="block rounded-xl border bg-card p-4 transition-colors duration-150 hover:border-primary/50"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold">
                      {productOfferStatusLabel(row.status)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {row.itemCount} item{row.itemCount === 1 ? "" : "s"}
                      {row.purchaseOrder?.orderNumber
                        ? ` · Order ${row.purchaseOrder.orderNumber}`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={cn(
                      buttonVariants({
                        variant: "outline",
                        className:
                          "pointer-events-none min-h-11 w-full justify-center sm:w-auto",
                      }),
                    )}
                  >
                    Open
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SupplierOffersPage({ searchParams }: PageProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Send offer</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Propose items to the company. Accepted offers become orders.
          </p>
        </div>
        <Link
          href="/supplier/offers/new"
          className={cn(buttonVariants({ className: "min-h-11" }))}
        >
          New offer
        </Link>
      </div>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading offers…</p>
        }
      >
        <OfferList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
