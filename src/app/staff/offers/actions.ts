"use server";

import { redirect } from "next/navigation";

import {
  isProductOfferDomainError,
} from "@/lib/product-offers/errors";
import {
  acceptProductOffer,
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
    const idempotencyKey = String(formData.get("idempotencyKey") ?? "");
    const result = await acceptProductOffer({
      productOfferId,
      idempotencyKey,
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
