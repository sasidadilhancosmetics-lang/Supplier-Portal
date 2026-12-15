"use client";

import { useActionState, useId, useMemo } from "react";

import {
  acceptProductOfferAction,
  placeProductOfferOrderAction,
  rejectProductOfferAction,
  type OfferReviewActionState,
} from "@/app/staff/offers/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const initial: OfferReviewActionState = { error: null };

function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

export function PlaceOrderAction({ productOfferId }: { productOfferId: string }) {
  const [state, action, pending] = useActionState(placeProductOfferOrderAction, initial);
  const idempotencyKey = useMemo(() => newIdempotencyKey(), []);
  return (
    <form action={action} className="space-y-2 rounded-xl border bg-card p-4">
      <input type="hidden" name="productOfferId" value={productOfferId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className={cn(buttonVariants({ className: "min-h-11 w-full sm:w-auto" }))}
      >
        {pending ? "Placing order…" : "Place PO"}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

export function ProductOfferReviewActions({
  productOfferId,
  canAccept,
  blockedReason,
}: {
  productOfferId: string;
  canAccept: boolean;
  /** Set when some lines still need assigning/syncing; Accept stays disabled. */
  blockedReason?: string | null;
}) {
  const [acceptState, acceptAction, acceptPending] = useActionState(
    acceptProductOfferAction,
    initial,
  );
  const [rejectState, rejectAction, rejectPending] = useActionState(
    rejectProductOfferAction,
    initial,
  );
  const reasonId = useId();
  const idempotencyKey = useMemo(() => newIdempotencyKey(), []);
  const pending = acceptPending || rejectPending;
  const error = acceptState.error ?? rejectState.error;

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <form action={rejectAction} className="space-y-3">
        <input type="hidden" name="productOfferId" value={productOfferId} />
        <label className="grid gap-1 text-sm" htmlFor={reasonId}>
          <span className="font-medium">Reject reason (optional)</span>
          <textarea
            id={reasonId}
            name="reason"
            rows={2}
            className="rounded-md border bg-background px-3 py-2"
            disabled={pending}
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className={cn(
            buttonVariants({
              variant: "outline",
              className: "min-h-11 w-full sm:w-auto",
            }),
          )}
        >
          {rejectPending ? "Rejecting…" : "Reject"}
        </button>
      </form>

      {canAccept ? (
        <form action={acceptAction}>
          <input type="hidden" name="productOfferId" value={productOfferId} />
          <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
          <button
            type="submit"
            disabled={pending || Boolean(blockedReason)}
            aria-busy={acceptPending || undefined}
            className={cn(
              buttonVariants({ className: "min-h-11 w-full sm:w-auto" }),
            )}
          >
            {acceptPending ? "Accepting…" : "Accept offer"}
          </button>
          {blockedReason ? (
            <p className="mt-2 text-sm text-muted-foreground" role="status">
              {blockedReason}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground" role="status">
          You can review this offer, but allocating (Accept) needs the Allocate
          order permission.
        </p>
      )}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
