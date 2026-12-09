/** Supplier-facing labels — never show raw enums in UI. */

export function isAgreedPriceAgreementStatus(
  status: string | null | undefined,
): boolean {
  return status === "SUPPLIER_CONFIRMED" || status === "STAFF_ATTESTED_AGREED";
}

/**
 * Unit price shown in the availability editor.
 * Never prefills an unaccepted company counter.
 * Prefer an existing offer/quote; otherwise use the supplier catalogue price.
 */
export function editableUnitPriceDefault(
  offer: {
    status: string;
    unitPrice?: string | null;
    supplierQuotedUnitPrice?: string | null;
    priceAgreement?: { status: string; unitPrice: string } | null;
  } | null,
  catalogueUnitPrice?: string | null,
): string {
  if (offer && offer.status !== "NOT_AVAILABLE") {
    if (isAgreedPriceAgreementStatus(offer.priceAgreement?.status)) {
      return offer.priceAgreement?.unitPrice ?? "";
    }
    if (offer.priceAgreement?.status === "COUNTER_PENDING") {
      return offer.supplierQuotedUnitPrice ?? "";
    }
    // Unsent drafts follow the live catalogue price; only a submitted quote is a commitment.
    if (offer.status === "DRAFT" && catalogueUnitPrice) return catalogueUnitPrice;
    const quoted = offer.supplierQuotedUnitPrice ?? offer.unitPrice;
    if (quoted) return quoted;
  }
  return catalogueUnitPrice ?? "";
}

export function supplierRequestStatusLabel(status: string): string {
  switch (status) {
    case "NEW":
      return "Need Reply";
    case "PARTIALLY_RESPONDED":
      return "Partly Answered";
    case "RESPONDED":
      return "Response Sent";
    case "CLOSED":
      return "Closed";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

export function supplierOfferStatusLabel(status: string): string {
  switch (status) {
    case "DRAFT":
      return "Draft";
    case "SUBMITTED":
      return "Submitted";
    case "NOT_AVAILABLE":
      return "Not available";
    case "EXPIRED":
      return "Reserve expired";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

/** Item still needs an availability answer from the supplier. */
export function itemNeedsAvailabilityAnswer(item: {
  offer: { status: string; notSelected?: boolean } | null;
}): boolean {
  if (!item.offer) return true;
  // Company closed it ("not selected this time") — nothing for the supplier to do.
  if (item.offer.notSelected) return false;
  return (
    item.offer.status === "DRAFT" ||
    item.offer.status === "EXPIRED" ||
    item.offer.status === "CANCELLED"
  );
}

/**
 * Collapse the full availability editor when every line already has a
 * submitted (or not-available) answer. Unanswered lines force the form open.
 */
export function shouldCollapseAvailabilityEditor(
  items: Array<{ offer: { status: string; notSelected?: boolean } | null }>,
): boolean {
  if (items.length === 0) return false;
  return items.every((item) => !itemNeedsAvailabilityAnswer(item));
}
