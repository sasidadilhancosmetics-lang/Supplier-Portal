"use server";

import { redirect } from "next/navigation";

import {
  isProductOfferDomainError,
} from "@/lib/product-offers/errors";
import { assignOfferLine } from "@/lib/product-offers/assign";
import {
  acceptProductOffer,
  placeProductOfferOrder,
  rejectProductOffer,
} from "@/lib/product-offers/mutations";

export type OfferReviewActionState = {
  error: string | null;
};

export async function acceptProductOfferAction(
  _prev: OfferReviewActionState,
  formData: FormData,
): Promise<OfferReviewActionState> {
  try {
    const productOfferId = String(formData.get("productOfferId") ?? "");
    await acceptProductOffer({
      productOfferId,
      idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
    });
    redirect(`/staff/offers/${productOfferId}?accepted=1`);
  } catch (error) {
    if (isProductOfferDomainError(error)) {
      return { error: error.message };
    }
    throw error;
  }
}

export async function placeProductOfferOrderAction(
  _prev: OfferReviewActionState,
  formData: FormData,
): Promise<OfferReviewActionState> {
  try {
    const result = await placeProductOfferOrder({
      productOfferId: String(formData.get("productOfferId") ?? ""),
      idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
    });
    redirect(
      `/staff/orders/${result.purchaseOrderId}?fromOffer=1&order=${encodeURIComponent(result.orderNumber)}`,
    );
  } catch (error) {
    if (isProductOfferDomainError(error)) {
      return { error: error.message };
    }
    throw error;
  }
}

/** Assign the line's brand or matched item to the supplier, then reload the review page. */
export async function assignOfferLineAction(formData: FormData): Promise<void> {
  const productOfferId = String(formData.get("productOfferId") ?? "");
  let error: string | null = null;
  try {
    await assignOfferLine({
      productOfferId,
      itemId: String(formData.get("itemId") ?? ""),
      action: String(formData.get("action") ?? ""),
    });
  } catch (e) {
    if (!isProductOfferDomainError(e)) throw e;
    error = e.message;
  }
  redirect(
    `/staff/offers/${productOfferId}${error ? `?error=${encodeURIComponent(error)}` : ""}`,
  );
}

export async function rejectProductOfferAction(
  _prev: OfferReviewActionState,
  formData: FormData,
): Promise<OfferReviewActionState> {
  try {
    const productOfferId = String(formData.get("productOfferId") ?? "");
    const reasonValue = formData.get("reason");
    const reason =
      typeof reasonValue === "string" && reasonValue.trim()
        ? reasonValue.trim()
        : undefined;
    await rejectProductOffer({ productOfferId, reason });
    redirect(`/staff/offers/${productOfferId}?rejected=1`);
  } catch (error) {
    if (isProductOfferDomainError(error)) {
      return { error: error.message };
    }
    throw error;
  }
}
