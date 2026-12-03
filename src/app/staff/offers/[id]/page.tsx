import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProductOfferReviewActions } from "@/components/staff/product-offer-review-actions";
import { buttonVariants } from "@/components/ui/button";
import { isAuthorizationError } from "@/lib/auth/errors";
import { canStaffPermission } from "@/lib/auth/guards";
import { isProductOfferDomainError } from "@/lib/product-offers/errors";
import { getCompanyProductOffer } from "@/lib/product-offers/queries";
import {
  formatOfferDelivery,
  productOfferStatusLabel,
} from "@/lib/product-offers/status-labels";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Review supplier offer" };
export const instant = false;

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ rejected?: string }>;
};

export default async function StaffProductOfferDetailPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const query = await searchParams;

  // Avoid colliding with negotiate route `/staff/offers/[offerId]/negotiate`
  // and treat unknown ids as not found.
  let offer: Awaited<ReturnType<typeof getCompanyProductOffer>>;
  try {
    offer = await getCompanyProductOffer(id);
  } catch (error) {
    if (
      (isProductOfferDomainError(error) && error.code === "NOT_FOUND") ||
      isAuthorizationError(error)
    ) {
      notFound();
    }
    throw error;
  }

  const canAccept = await canStaffPermission("ALLOCATE_ORDER");
  const waiting = offer.status === "SUBMITTED";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {query.rejected ? (
        <p
          role="status"
          className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm"
        >
          Offer rejected.
        </p>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">
            {offer.supplier.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {productOfferStatusLabel(offer.status)}
            {offer.purchaseOrder?.orderNumber
              ? ` · ${offer.purchaseOrder.orderNumber}`
              : ""}
          </p>
        </div>
        <Link
          href="/staff/offers"
          className={cn(
            buttonVariants({ variant: "outline", className: "min-h-11" }),
          )}
        >
          Back
        </Link>
      </div>

      {offer.purchaseOrder ? (
        <Link
          href={`/staff/orders/${offer.purchaseOrder.id}`}
          className={cn(buttonVariants({ className: "min-h-11 w-fit" }))}
        >
          Open order {offer.purchaseOrder.orderNumber}
        </Link>
      ) : null}

      <ul className="flex flex-col gap-3">
        {offer.items.map((item) => (
          <li key={item.id} className="rounded-xl border bg-card p-4">
            <div className="flex gap-4">
              {item.hasMedia ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/product-offers/media/${item.id}`}
                  alt={item.title}
                  className="h-24 w-24 shrink-0 rounded-md object-cover"
                />
              ) : null}
              <div className="min-w-0 space-y-1">
                <p className="font-medium">{item.title}</p>
                {item.brandName ? (
                  <p className="text-sm text-muted-foreground">{item.brandName}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  Qty {item.quantityOffered} · {item.currencyCode}{" "}
                  {item.unitPrice} ·{" "}
                  {formatOfferDelivery({
                    deliveryImmediate: item.deliveryImmediate,
                    availableDate: item.availableDate,
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {item.kind === "new"
                    ? "New item (one-time buy if accepted)"
                    : "Catalogue item"}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {waiting ? (
        <ProductOfferReviewActions
          productOfferId={offer.id}
          canAccept={canAccept}
        />
      ) : null}
    </div>
  );
}
