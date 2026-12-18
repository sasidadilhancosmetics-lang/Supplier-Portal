"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isAuthorizationError } from "@/lib/auth/errors";
import { isPastPortalCalendarDate, parseCalendarDateInput } from "@/lib/dates";
import { getSupplierOrderForDelivery } from "@/lib/deliveries/queries";
import { scheduleDelivery } from "@/lib/deliveries/schedule";
import { cancelPurchaseOrder } from "@/lib/orders/cancel";
import { confirmPurchaseOrder } from "@/lib/orders/confirm";
import { isOrderDomainError } from "@/lib/orders/errors";

export type ConfirmOrderActionResult =
  | {
      ok: true;
      purchaseOrderId: string;
      orderNumber: string;
      confirmedAt: string;
    }
  | { ok: false; message: string; code?: string };

export type CancelOrderActionResult =
  | {
      ok: true;
      purchaseOrderId: string;
      orderNumber: string;
      cancelledAt: string;
      status: string;
    }
  | { ok: false; message: string; code?: string; fieldErrors?: Record<string, string> };

function revalidateOrderPaths(purchaseOrderId: string) {
  revalidatePath("/supplier/orders");
  revalidatePath(`/supplier/orders/${purchaseOrderId}`);
  revalidatePath(`/staff/orders/${purchaseOrderId}`);
  revalidatePath("/staff/orders");
}

/** One delivery for everything still unscheduled. Skips when a retry already planned it. */
async function planFullDelivery(purchaseOrderId: string, date: string, idempotencyKey: string) {
  const order = await getSupplierOrderForDelivery(purchaseOrderId);
  if (!order.canSubmitDelivery) return;
  await scheduleDelivery({
    idempotencyKey,
    purchaseOrderId,
    plannedDeliveryAt: date,
    notes: "",
    confirmed: true,
    lines: order.lines
      .filter((line) => line.canSubmit)
      .map((line) => ({ orderItemId: line.orderItemId, quantity: line.remainingDeliverable })),
  });
}

export async function confirmPurchaseOrderAction(
  _prev: ConfirmOrderActionResult | undefined,
  formData: FormData,
): Promise<ConfirmOrderActionResult> {
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "");
  const deliveryDate = String(formData.get("deliveryDate") ?? "").trim();
  // Checked before confirming: a bad date must not leave a confirmed order behind.
  if (deliveryDate && (!parseCalendarDateInput(deliveryDate) || isPastPortalCalendarDate(deliveryDate))) {
    return { ok: false, message: "Choose today or a future delivery date." };
  }
  const creditRaw = String(formData.get("creditDays") ?? "").trim();
  const creditDays = creditRaw && /^\d{1,3}$/.test(creditRaw) ? Number(creditRaw) : null;
  let planFailedFor: string | null = null;
  try {
    const orderItemIds = formData
      .getAll("orderItemId")
      .map(String)
      .map((id) => id.trim())
      .filter(Boolean);
    const result = await confirmPurchaseOrder({
      idempotencyKey,
      purchaseOrderId: String(formData.get("purchaseOrderId") ?? ""),
      ...(orderItemIds.length ? { orderItemIds } : {}),
      ...(creditDays !== null ? { creditDays } : {}),
    });
    if (deliveryDate) {
      try {
        await planFullDelivery(result.purchaseOrderId, deliveryDate, idempotencyKey);
      } catch {
        planFailedFor = result.purchaseOrderId;
      }
      revalidatePath("/supplier");
      revalidatePath("/supplier/deliveries");
      revalidatePath("/staff/deliveries");
    }
    revalidateOrderPaths(result.purchaseOrderId);
    if (!planFailedFor) return {
      ok: true,
      purchaseOrderId: result.purchaseOrderId,
      orderNumber: result.orderNumber,
      confirmedAt: result.confirmedAt,
    };
  } catch (error) {
    if (isAuthorizationError(error)) {
      return { ok: false, message: "You do not have permission to do that." };
    }
    if (isOrderDomainError(error)) {
      return { ok: false, message: error.message, code: error.code };
    }
    return { ok: false, message: "Something went wrong. Please try again." };
  }
  // Outside the try: redirect() works by throwing.
  redirect(`/supplier/orders/${planFailedFor}/deliver?planFailed=1`);
}

export async function cancelPurchaseOrderAction(
  _prev: CancelOrderActionResult | undefined,
  formData: FormData,
): Promise<CancelOrderActionResult> {
  try {
    const result = await cancelPurchaseOrder({
      idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
      purchaseOrderId: String(formData.get("purchaseOrderId") ?? ""),
      cancelReason: String(formData.get("cancelReason") ?? ""),
    });
    revalidateOrderPaths(result.purchaseOrderId);
    return {
      ok: true,
      purchaseOrderId: result.purchaseOrderId,
      orderNumber: result.orderNumber,
      cancelledAt: result.cancelledAt,
      status: result.status,
    };
  } catch (error) {
    if (isAuthorizationError(error)) {
      return { ok: false, message: "You do not have permission to do that." };
    }
    if (isOrderDomainError(error)) {
      return {
        ok: false,
        message: error.message,
        code: error.code,
        fieldErrors: error.fieldErrors,
      };
    }
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}
