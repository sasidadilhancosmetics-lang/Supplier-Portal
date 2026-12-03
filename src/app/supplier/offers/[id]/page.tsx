import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { isAuthorizationError } from "@/lib/auth/errors";
import { isProductOfferDomainError } from "@/lib/product-offers/errors";
import { getSupplierProductOffer } from "@/lib/product-offers/queries";
import {
  formatOfferDelivery,
  productOfferStatusLabel,
} from "@/lib/product-offers/status-labels";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Offer detail" };
export const instant = false;

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sent?: string }>;
};

export default async function SupplierOfferDetailPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const query = await searchParams;
  let offer: Awaited<ReturnType<typeof getSupplierProductOffer>>;
  try {
    offer = await getSupplierProductOffer(id);
  } catch (error) {
    if (
      (isProductOfferDomainError(error) && error.code === "NOT_FOUND") ||
      isAuthorizationError(error)
    ) {
      notFound();
    }
    throw error;
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      {query.sent ? (
        <p
          role="status"
          className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm"
        >
          Offer sent to the company.
        </p>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">
            {productOfferStatusLabel(offer.status)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {offer.items.length} item{offer.items.length === 1 ? "" : "s"}
          </p>
        </div>
        <Link
          href="/supplier/offers"
          className={cn(
            buttonVariants({ variant: "outline", className: "min-h-11" }),
          )}
        >
          Back
        </Link>
      </div>

      {offer.purchaseOrder?.orderNumber ? (
        <Link
          href={`/supplier/orders/${offer.purchaseOrder.id}`}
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
                  className="h-20 w-20 shrink-0 rounded-md object-cover"
                />
              ) : null}
              <div className="min-w-0 space-y-1">
                <p className="font-medium">{item.title}</p>
                <p className="text-sm text-muted-foreground">
                  Qty {item.quantityOffered} · {item.currencyCode}{" "}
                  {item.unitPrice} ·{" "}
                  {formatOfferDelivery({
                    deliveryImmediate: item.deliveryImmediate,
                    availableDate: item.availableDate,
                  })}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
