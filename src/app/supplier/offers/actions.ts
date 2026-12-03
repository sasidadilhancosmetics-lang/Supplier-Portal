"use server";

import { redirect } from "next/navigation";

import {
  isProductOfferDomainError,
} from "@/lib/product-offers/errors";
import { submitProductOffer } from "@/lib/product-offers/mutations";

export type SubmitOfferActionState = {
  error: string | null;
};

export async function submitProductOfferAction(
  _prev: SubmitOfferActionState,
  formData: FormData,
): Promise<SubmitOfferActionState> {
  try {
    const linesRaw = formData.get("linesJson");
    if (typeof linesRaw !== "string") {
      return { error: "Add at least one item." };
    }
    let lines: unknown;
    try {
      lines = JSON.parse(linesRaw);
    } catch {
      return { error: "Invalid offer payload." };
    }
    const notesValue = formData.get("notes");
    const notes =
      typeof notesValue === "string" && notesValue.trim()
        ? notesValue.trim()
        : undefined;

    const result = await submitProductOffer({ notes, lines });
    redirect(`/supplier/offers/${result.productOfferId}?sent=1`);
  } catch (error) {
    if (isProductOfferDomainError(error)) {
      return { error: error.message };
    }
    throw error;
  }
}
