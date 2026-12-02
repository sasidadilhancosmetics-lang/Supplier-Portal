export const COSMO_OSF_CONTRACT_VERSION = "cosmo-osf-push.v1" as const;

/** Soft cap for one cosmo-osf-push.v1 body (full Main OSF can be ~3k SKUs). */
export const COSMO_OSF_MAX_ITEMS = 5000;

/** Bounded max Cosmo availability-request suggestions per push (F2A). */
export const COSMO_OSF_MAX_REQUEST_SUGGESTIONS = 5000;

export const COSMO_OSF_IDEMPOTENCY_KEY_MIN = 8;
export const COSMO_OSF_IDEMPOTENCY_KEY_MAX = 128;

/** Prisma Decimal(18, 4) fractional digit limit for suggestedRequestQty. */
export const COSMO_OSF_QTY_DECIMAL_SCALE = 4;

/** Import Review deep link (diagnostics). Prefer board for Cosmo Send success. */
export function osfImportReviewPath(importId: string): string {
  return `/staff/osf-imports/${importId}`;
}

/** Staff OSF board — primary surface after Cosmo Send (board-first). */
export function osfBoardPath(): string {
  return "/staff/osf";
}
