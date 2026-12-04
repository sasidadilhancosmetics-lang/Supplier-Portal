/**
 * Company-side closure markers (stored in AvailabilityOffer.cancelReason /
 * SupplierRequest.cancelReason). Client-safe: supplier UI reads them to show
 * "Not selected this time" instead of asking the supplier to answer again.
 */
export const OFFER_NOT_SELECTED_REASON = "Not selected by company"
export const REQUEST_WITHDRAWN_REASON = "Withdrawn by company"

export function isOfferNotSelected(offer: {
  status: string
  cancelReason?: string | null
} | null | undefined): boolean {
  return offer?.status === "CANCELLED" && offer.cancelReason === OFFER_NOT_SELECTED_REASON
}
