import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AllocateForm } from "@/components/staff/allocate-form";
import { buttonVariants } from "@/components/ui/button";
import { OrderDomainError } from "@/lib/orders/errors";
import { listAllocatableOffersForRequest } from "@/lib/orders/queries";
import {
  COSMO_LINK_REQUIRED_MESSAGE,
  isSupplierLinkedToCosmo,
} from "@/lib/suppliers/cosmo-link";
import { cn } from "@/lib/utils";

export const instant = false;

export const metadata: Metadata = { title: "Allocate order" };

type PageProps = {
  searchParams: Promise<{ requestId?: string }>;
};

export default async function AllocateOrderPage({ searchParams }: PageProps) {
  const { requestId } = await searchParams;
  if (!requestId) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Allocate order</h1>
        <p className="text-base leading-7 text-muted-foreground">
          Choose a supplier request with submitted availability and an active
          reserve, then use Allocate order from the review page.
        </p>
        <Link
          href="/staff/requests"
          className={cn(buttonVariants({ className: "min-h-11 w-fit" }))}
        >
          Supplier requests
        </Link>
      </div>
    );
  }

  let result;
  try {
    result = await listAllocatableOffersForRequest(requestId);
  } catch (error) {
    if (error instanceof OrderDomainError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  const cosmoLinked = isSupplierLinkedToCosmo(result.supplier);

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
              <p className="text-sm text-muted-foreground">Create purchase order</p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Order from {result.supplier.name}
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Order at the supplier&apos;s offered price, or negotiate first. Only offers still held by the supplier are shown.
              </p>
              {!cosmoLinked ? (
                <p role="alert" className="text-sm text-destructive">
                  {COSMO_LINK_REQUIRED_MESSAGE}{" "}
                  <Link
                    href={`/admin/suppliers/${result.supplierId}`}
                    className="underline"
                  >
                    Open supplier profile
                  </Link>
                  .
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/staff/requests/compare/${result.requirementId}?from=${result.id}`}
                className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
              >
                Compare suppliers
              </Link>
              <Link
                href={`/staff/requests/${result.id}`}
                className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
              >
                Back to request
              </Link>
            </div>
          </div>
        </div>
      </div>

      {!cosmoLinked ? null : result.allocatableLines.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed bg-card p-4">
          <p className="text-sm text-muted-foreground">
            No lines are allocatable right now. Allocation requires submitted
            availability, a live reserve, and remaining quantity.
          </p>
          {result.skipped.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {result.skipped.map((row) => (
                <li key={`${row.productName}-${row.reason}`}>
                  {row.productName}: {row.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <AllocateForm
          supplierId={result.supplierId}
          supplierName={result.supplier.name}
          requestId={result.id}
          lines={result.allocatableLines}
        />
      )}
    </div>
  );
}
