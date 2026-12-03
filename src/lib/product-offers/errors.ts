export type ProductOfferErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "CONFLICT"
  | "IDEMPOTENCY_CONFLICT";

export class ProductOfferDomainError extends Error {
  readonly code: ProductOfferErrorCode;
  readonly retryable: boolean;

  constructor(
    code: ProductOfferErrorCode,
    message: string,
    options?: { retryable?: boolean },
  ) {
    super(message);
    this.name = "ProductOfferDomainError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
  }
}

export function isProductOfferDomainError(
  error: unknown,
): error is ProductOfferDomainError {
  return error instanceof ProductOfferDomainError;
}
