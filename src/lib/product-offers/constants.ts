export const PRODUCT_OFFER_PAGE_SIZE = 20;

/** Offer validity after submit: 7×24h UTC. */
export const PRODUCT_OFFER_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

export const PRODUCT_OFFER_ACCEPT_IDEMPOTENCY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Max private offer photo size (bytes). */
export const PRODUCT_OFFER_MEDIA_MAX_BYTES = 500 * 1024;

export const PRODUCT_OFFER_ALLOWED_MEDIA_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export function acceptIdempotencyScope(actorUserId: string) {
  return `productOffer.accept:${actorUserId}`;
}
