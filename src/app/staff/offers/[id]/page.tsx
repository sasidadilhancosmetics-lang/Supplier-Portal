import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { assignOfferLineAction } from "@/app/staff/offers/actions";
import { PlaceOrderAction, ProductOfferReviewActions } from "@/components/staff/product-offer-review-actions";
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
  searchParams: Promise<{ rejected?: string; accepted?: string; error?: string }>;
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
  const canAssign = await canStaffPermission("MANAGE_SUPPLIERS");
  const waiting = offer.status === "SUBMITTED";
  const notReady = offer.items.filter((item) => !item.facts.ready).length;
  const blockedReason = notReady
    ? `${notReady} line${notReady === 1 ? "" : "s"} still need${notReady === 1 ? "s" : ""} assigning or syncing from Cosmo OS before you can accept.`
    : null;

  function AssignButton({ itemId, action, label }: { itemId: string; action: "BRAND" | "ITEM"; label: string }) {
    return (
      <form action={assignOfferLineAction}>
        <input type="hidden" name="productOfferId" value={offer.id} />
        <input type="hidden" name="itemId" value={itemId} />
        <input type="hidden" name="action" value={action} />
        <button type="submit" className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}>
          {label}
        </button>
      </form>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {query.accepted ? (
        <p role="status" className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
          Offer accepted. Place the PO when you are ready.
        </p>
      ) : null}
      {query.error ? (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {query.error}
        </p>
      ) : null}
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
                {item.barcode ? (
                  <p className="text-sm text-muted-foreground">Barcode {item.barcode}</p>
                ) : null}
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
                  {item.kind === "new" ? "New item (not yet linked to our catalogue)" : "Catalogue item"}
                </p>
              </div>
            </div>

            {waiting ? (
              <div className="mt-3 space-y-2 border-t pt-3 text-sm">
                {item.facts.ready ? (
                  <p className="text-muted-foreground">
                    Ready: {item.facts.product?.name ?? item.title} is linked and assigned to this supplier.
                  </p>
                ) : null}

                {item.facts.brand && !item.facts.brandAssigned ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p>{offer.supplier.name} is not assigned the brand {item.facts.brand.name}.</p>
                    {canAssign ? <AssignButton itemId={item.id} action="BRAND" label="Assign brand" /> : null}
                  </div>
                ) : null}

                {!item.facts.brand ? (
                  <p>
                    Brand &ldquo;{item.brandName ?? "unknown"}&rdquo; is not in our system. Add it in Cosmo OS and
                    sync it to the portal, then reload this page.
                  </p>
                ) : null}

                {item.facts.product && !item.facts.ready && item.facts.brandAssigned ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p>
                      Matches our item {item.facts.product.name}
                      {item.facts.product.sku ? ` (${item.facts.product.sku})` : ""}
                      {item.facts.product.barcode ? ` · barcode ${item.facts.product.barcode}` : ""}
                      {item.facts.productHidden ? ". Currently hidden from this supplier." : "."}
                    </p>
                    {canAssign ? <AssignButton itemId={item.id} action="ITEM" label="Assign item" /> : null}
                  </div>
                ) : null}

                {item.facts.product && !item.facts.ready && !item.facts.brandAssigned ? (
                  <p className="text-muted-foreground">
                    Matches our item {item.facts.product.name}. Assign the brand first, then the item.
                  </p>
                ) : null}

                {!item.facts.product && item.facts.brand ? (
                  <p>
                    We have the brand but no item with this barcode or name. Add the item in Cosmo OS and sync it to
                    the portal, then reload this page.
                  </p>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      {waiting ? (
        <ProductOfferReviewActions
          productOfferId={offer.id}
          canAccept={canAccept}
          blockedReason={blockedReason}
        />
      ) : null}

      {offer.status === "ACCEPTED" && canAccept ? <PlaceOrderAction productOfferId={offer.id} /> : null}
    </div>
  );
}
