"use server";

import { revalidatePath } from "next/cache";

import { isAuthorizationError } from "@/lib/auth/errors";
import { allocatePurchaseOrder } from "@/lib/orders/allocate";
import { isOrderDomainError } from "@/lib/orders/errors";
import { closeNotSelectedOffers, withdrawSupplierRequest } from "@/lib/requests/close";
import { isRequestDomainError } from "@/lib/requests/errors";

export type SimpleActionResult = { ok: true; message: string } | { ok: false; message: string };

function errorMessage(error: unknown): string {
  if (isRequestDomainError(error) || isOrderDomainError(error)) return error.message;
  if (isAuthorizationError(error)) return "Not found.";
  throw error;
}

function revalidateRequests() {
  revalidatePath("/staff/requests", "layout");
  revalidatePath("/staff/orders");
}

export async function closeNotSelectedOffersAction(requestItemIds: string[]): Promise<SimpleActionResult> {
  try {
    const result = await closeNotSelectedOffers({ requestItemIds });
    revalidateRequests();
    if (result.closedCount === 0) {
      return { ok: true, message: "Nothing to close — those offers are already closed or ordered." };
    }
    return {
      ok: true,
      message: `Closed ${result.closedCount} offer${result.closedCount === 1 ? "" : "s"}. Suppliers were told they were not selected.`,
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

export async function withdrawSupplierRequestAction(supplierRequestId: string): Promise<SimpleActionResult> {
  try {
    await withdrawSupplierRequest({ supplierRequestId });
    revalidateRequests();
    return { ok: true, message: "Request withdrawn. The supplier was told no reply is needed." };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

export type CompareAllocateResult = {
  created: { supplierId: string; supplierName: string; purchaseOrderId: string; orderNumber: string }[];
  failed: { supplierId: string; supplierName: string; message: string; code?: string }[];
};

/**
 * Create one purchase order per supplier from the comparison view.
 * Each supplier is a separate allocate transaction (own idempotency key), so a
 * failure for one supplier does not undo the others — the result says which.
 * Offer ownership is re-checked inside allocate; the client's supplierId is
 * only a grouping hint.
 */
export async function allocateFromComparisonAction(input: {
  groups: {
    supplierId: string;
    supplierName: string;
    idempotencyKey: string;
    lines: { availabilityOfferId: string; quantity: string; useCashPrice?: boolean }[];
  }[];
  abovePlan?: { acknowledged: true; reason: string };
}): Promise<CompareAllocateResult> {
  const result: CompareAllocateResult = { created: [], failed: [] };
  const groups = (input.groups ?? []).filter((group) => group.lines.length > 0).slice(0, 20);
  for (const group of groups) {
    try {
      const po = await allocatePurchaseOrder({
        idempotencyKey: group.idempotencyKey,
        supplierId: group.supplierId,
        lines: group.lines,
        abovePlan: input.abovePlan?.reason.trim()
          ? { acknowledged: true, reason: input.abovePlan.reason.trim() }
          : undefined,
      });
      result.created.push({ supplierId: group.supplierId, supplierName: group.supplierName, ...po });
    } catch (error) {
      if (isOrderDomainError(error)) {
        result.failed.push({ supplierId: group.supplierId, supplierName: group.supplierName, message: error.message, code: error.code });
      } else if (isAuthorizationError(error)) {
        result.failed.push({ supplierId: group.supplierId, supplierName: group.supplierName, message: "Not allowed to create orders." });
      } else {
        throw error;
      }
    }
  }
  if (result.created.length) revalidateRequests();
  return result;
}
