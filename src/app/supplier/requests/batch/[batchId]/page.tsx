import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AvailabilityForm } from "@/components/supplier/availability-form";
import { ClosedRequestNotice } from "@/components/supplier/closed-request-notice";
import { PriceCounterResponse } from "@/components/supplier/price-counter-response";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime } from "@/lib/dates";
import { getBoardSendBatchForSupplier } from "@/lib/osf-board/batch-requests";
import { isRequestDomainError } from "@/lib/requests/errors";
import {
  itemNeedsAvailabilityAnswer,
  supplierRequestStatusLabel,
} from "@/lib/supplier/request-labels";
import { cn } from "@/lib/utils";

import { isAwaitingSupplierReply } from "@/lib/requests/status-labels"

export const instant = false;

type PageProps = {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<{ view?: string }>;
};

export const metadata: Metadata = { title: "Respond to request" };

export default async function SupplierRequestBatchPage({
  params,
  searchParams,
}: PageProps) {
  const { batchId } = await params;
  const { view } = await searchParams;
  let batch;
  try {
    batch = await getBoardSendBatchForSupplier(batchId);
  } catch (error) {
    if (isRequestDomainError(error) && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  // Show only brands still needing a reply or price answer (all via ?view=all, e.g. Responded tab).
  const open = batch.requests.filter((r) =>
    r.items.some(
      (i) =>
        itemNeedsAvailabilityAnswer(i) ||
        i.offer?.priceAgreement?.status === "COUNTER_PENDING",
    ),
  )
  const visible = open.length && view !== "all" ? open : batch.requests

  const answerable = visible.filter((r) => r.status !== "CLOSED" && r.status !== "CANCELLED")

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {batch.title}
            </h1>
            <Badge variant="outline">
              {supplierRequestStatusLabel(batch.status)}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {batch.itemCount} item{batch.itemCount === 1 ? "" : "s"}
            {isAwaitingSupplierReply(batch.status) && batch.responseDeadline
              ? ` · Reply due ${formatDateTime(batch.responseDeadline)}`
              : ""}
          </p>
          <p className="text-sm text-muted-foreground">
            One board send — respond item by item below.
          </p>
        </div>
        <Link
          href="/supplier/requests"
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

      <div className="flex flex-col gap-8">
        {visible.map((request) => (
          <section
            key={request.id}
            className="flex flex-col gap-4 border-t border-border pt-6 first:border-t-0 first:pt-0"
            aria-labelledby={`batch-brand-${request.id}`}
          >
            {visible.length > 1 ? (
              <h2
                id={`batch-brand-${request.id}`}
                className="text-lg font-semibold tracking-tight"
              >
                {request.brand.name}
              </h2>
            ) : null}
            {request.reference ? (
              <p className="text-sm text-muted-foreground">Ref {request.reference}</p>
            ) : null}

            {request.status === "CLOSED" || request.status === "CANCELLED" ? (
              <ClosedRequestNotice items={request.items} />
            ) : (
              <PriceCounterResponse
                supplierRequestId={request.id}
                items={request.items}
                focusOfferId={null}
                autoFocus={false}
              />
            )}
          </section>
        ))}

        {/* One reply and one submit for every brand in this send. */}
        {answerable.length ? (
          <AvailabilityForm
            supplierRequestId={answerable[0].id}
            items={answerable.flatMap((request) =>
              request.items.map((item) => ({
                ...item,
                supplierRequestId: request.id,
                brandName: request.brand.name,
              })),
            )}
            expectedDeliveryAt={answerable[0].expectedDeliveryAt}
            returnTo={`/supplier/requests/batch/${batchId}`}
          />
        ) : null}
      </div>
    </div>
  );
}
