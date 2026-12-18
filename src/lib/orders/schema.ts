import { z } from "zod";
import { availabilityQuantity, quantityUnits } from "@/lib/requests/availability-splits";

const uuidSchema = z
  .string()
  .trim()
  .uuid({ message: "Idempotency key must be a UUID." });

const positiveQty = z
  .string()
  .trim()
  .regex(availabilityQuantity, "Enter up to four decimal places.")
  .refine((value) => (quantityUnits(value) ?? BigInt(0)) > 0, "Quantity must be a positive number.");

export const allocateLineSchema = z.object({
  availabilityOfferId: z.string().trim().min(1),
  quantity: positiveQty,
  splitDate: z.iso.date().optional(),
  /** Order this line at the supplier's cash price (must exist on the offer). */
  useCashPrice: z.boolean().optional(),
});

export const allocateInputSchema = z.object({
  idempotencyKey: uuidSchema,
  supplierId: z.string().trim().min(1),
  lines: z.array(allocateLineSchema).min(1, "Add at least one line."),
  abovePlan: z
    .object({
      acknowledged: z.literal(true),
      reason: z.string().trim().min(1, "Above-plan reason is required."),
    })
    .optional(),
});

export const previewAllocationSchema = z.object({
  supplierId: z.string().trim().min(1),
  lines: z.array(allocateLineSchema).min(1),
});

export const confirmOrderInputSchema = z.object({
  idempotencyKey: uuidSchema,
  purchaseOrderId: z.string().trim().min(1),
  /** When set, only these lines stay; others are cancelled before confirm. Omit = all lines. */
  orderItemIds: z.array(z.string().trim().min(1)).optional(),
  /** Credit period the supplier gives (days). Required unless every confirmed line is a cash line. */
  creditDays: z.number().int().min(0).max(365).optional(),
});

export const cancelOrderInputSchema = z.object({
  idempotencyKey: uuidSchema,
  purchaseOrderId: z.string().trim().min(1),
  cancelReason: z
    .string()
    .trim()
    .min(1, "Cancellation reason is required.")
    .max(500, "Cancellation reason must be at most 500 characters."),
});

const agreedDateSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
    .optional(),
)

export const supplierOrderListQuerySchema = z.object({
  status: z
    .enum(["SENT", "CONFIRMED", "CANCELLED", "DRAFT", "PARTIALLY_DELIVERED", "PARTIALLY_CANCELLED", "DELIVERED"])
    .optional(),
  /** Filter POs that have a line with this agreed/expected delivery calendar day. */
  agreedDate: agreedDateSchema,
  page: z.coerce.number().int().min(1).default(1),
});

export const staffOrderListQuerySchema = z.object({
  status: z
    .enum([
      "SENT",
      "CONFIRMED",
      "CANCELLED",
      "DRAFT",
      "PARTIALLY_DELIVERED",
      "PARTIALLY_CANCELLED",
      "DELIVERED",
      "AWAITING_CONFIRMATION",
    ])
    .optional(),
  agreedDate: agreedDateSchema,
  page: z.coerce.number().int().min(1).default(1),
});

export type AllocateInput = z.infer<typeof allocateInputSchema>;
export type PreviewAllocationInput = z.infer<typeof previewAllocationSchema>;
export type ConfirmOrderInput = z.infer<typeof confirmOrderInputSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderInputSchema>;

/** Stable payload for idempotency hashing (sorted line ids). */
export function canonicalAllocatePayload(input: {
  supplierId: string;
  lines: { availabilityOfferId: string; quantity: string; splitDate?: string; useCashPrice?: boolean }[];
  abovePlan?: { acknowledged: true; reason: string };
}) {
  const lines = [...input.lines]
    .map((l) => ({
      availabilityOfferId: l.availabilityOfferId,
      quantity: l.quantity,
      ...(l.splitDate ? { splitDate: l.splitDate } : {}),
      ...(l.useCashPrice ? { useCashPrice: true } : {}),
    }))
    .sort((a, b) =>
      a.availabilityOfferId.localeCompare(b.availabilityOfferId) ||
      (a.splitDate ?? "").localeCompare(b.splitDate ?? ""),
    );
  return {
    supplierId: input.supplierId,
    lines,
    abovePlan: input.abovePlan
      ? {
          acknowledged: true as const,
          reason: input.abovePlan.reason,
        }
      : undefined,
  };
}

export function canonicalConfirmPayload(input: {
  purchaseOrderId: string
  orderItemIds?: string[]
  creditDays?: number
}) {
  const orderItemIds = input.orderItemIds?.length
    ? [...new Set(input.orderItemIds)].sort()
    : undefined
  return {
    purchaseOrderId: input.purchaseOrderId,
    ...(orderItemIds ? { orderItemIds } : {}),
    ...(input.creditDays != null ? { creditDays: input.creditDays } : {}),
  }
}

export function canonicalCancelPayload(input: {
  purchaseOrderId: string;
  cancelReason: string;
}) {
  return {
    purchaseOrderId: input.purchaseOrderId,
    cancelReason: input.cancelReason.trim(),
  };
}
