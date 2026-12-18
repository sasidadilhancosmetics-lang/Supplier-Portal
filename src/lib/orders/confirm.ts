import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { requireSupplier } from "@/lib/auth/guards";
import type { ProvisionedAppUser } from "@/lib/auth/types";
import { parseCalendarDateInput, todayCalendarDateInPortalTz } from "@/lib/dates";
import { groupLinesByPlannedDay } from "@/lib/deliveries/planned-from-expected";
import { prisma } from "@/lib/db";
import { createId } from "@/lib/id";
import { createUserNotification } from "@/lib/notifications";

import { CONFIRM_MAX_TRANSIENT_ATTEMPTS } from "./constants";
import { OrderDomainError, isOrderDomainError } from "./errors";
import {
  claimConfirmIdempotency,
  completeConfirmIdempotency,
  hashConfirmPayload,
  type ConfirmIdempotencyResult,
} from "./idempotency";
import { lockPurchaseOrderForUpdate } from "./locks";
import { resolveCompanyOrderNotificationRecipients } from "./notifications";
import { confirmOrderInputSchema, type ConfirmOrderInput } from "./schema";

function isTransientPrisma(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return error.code === "P2034" || error.code === "P2028";
}

/** @deprecated Use resolveCompanyOrderNotificationRecipients */
export async function resolveConfirmNotificationRecipients(
  tx: Prisma.TransactionClient,
  args: { companyId: string; purchaseOrderId: string },
): Promise<string[]> {
  return resolveCompanyOrderNotificationRecipients(tx, args);
}

async function confirmOnce(
  user: ProvisionedAppUser,
  input: ConfirmOrderInput,
): Promise<ConfirmIdempotencyResult> {
  const keepIds = input.orderItemIds?.length
    ? [...new Set(input.orderItemIds)]
    : null;
  const requestHash = hashConfirmPayload({
    purchaseOrderId: input.purchaseOrderId,
    ...(keepIds ? { orderItemIds: keepIds } : {}),
    ...(input.creditDays != null ? { creditDays: input.creditDays } : {}),
  });
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const claim = await claimConfirmIdempotency(tx, {
        actorUserId: user.id,
        key: input.idempotencyKey,
        requestHash,
        now,
      });
      if (claim.kind === "replay") {
        return claim.result;
      }

      const owned = await tx.purchaseOrder.findFirst({
        where: {
          id: input.purchaseOrderId,
          supplierId: user.supplierId!,
          companyId: user.companyId,
        },
        select: { id: true },
      });
      if (!owned) {
        throw new OrderDomainError("NOT_FOUND", "Purchase order not found.");
      }

      await lockPurchaseOrderForUpdate(tx, owned.id);

      const po = await tx.purchaseOrder.findFirst({
        where: {
          id: owned.id,
          supplierId: user.supplierId!,
          companyId: user.companyId,
        },
        include: {
          items: {
            select: {
              id: true,
              quantityOrdered: true,
              quantityCancelled: true,
              quantityVerifiedReceived: true,
              availabilityOfferId: true,
              isCashPrice: true,
              status: true,
            },
          },
        },
      });

      if (!po) {
        throw new OrderDomainError("NOT_FOUND", "Purchase order not found.");
      }

      if (po.status === "CONFIRMED") {
        throw new OrderDomainError(
          "INVALID_STATUS",
          "This purchase order is already confirmed.",
        );
      }

      if (po.status === "CANCELLED" || po.status === "PARTIALLY_CANCELLED") {
        throw new OrderDomainError(
          "INVALID_STATUS",
          "Cannot confirm a cancelled purchase order.",
        );
      }

      if (po.status !== "SENT") {
        throw new OrderDomainError(
          "INVALID_STATUS",
          `Cannot confirm a purchase order in status ${po.status}.`,
        );
      }

      if (keepIds) {
        const known = new Set(po.items.map((item) => item.id));
        for (const id of keepIds) {
          if (!known.has(id)) {
            throw new OrderDomainError(
              "VALIDATION",
              "One or more selected lines are not on this order.",
            );
          }
        }
        const releaseByOffer = new Map<string, Prisma.Decimal>();
        for (const item of po.items) {
          if (keepIds.includes(item.id)) continue;
          const ordered = new Prisma.Decimal(item.quantityOrdered);
          const cancelled = new Prisma.Decimal(item.quantityCancelled);
          const verified = new Prisma.Decimal(item.quantityVerifiedReceived);
          if (verified.gt(0)) {
            throw new OrderDomainError(
              "INVALID_STATUS",
              "Cannot drop a line that already has verified receipt.",
            );
          }
          const releaseQty = ordered.minus(cancelled);
          if (releaseQty.lte(0)) continue;
          await tx.orderItem.update({
            where: { id: item.id },
            data: {
              quantityCancelled: ordered,
              status: "CANCELLED",
              cancelledAt: now,
              cancelReason: "Not confirmed by supplier",
            },
          });
          if (item.availabilityOfferId) {
            const prev =
              releaseByOffer.get(item.availabilityOfferId) ??
              new Prisma.Decimal(0);
            releaseByOffer.set(
              item.availabilityOfferId,
              prev.plus(releaseQty),
            );
          }
        }
        for (const [offerId, releaseQty] of [...releaseByOffer.entries()].sort(
          (a, b) => a[0].localeCompare(b[0]),
        )) {
          const offer = await tx.availabilityOffer.findUniqueOrThrow({
            where: { id: offerId },
          });
          const beforeActive = new Prisma.Decimal(offer.quantityOrderedActive);
          if (beforeActive.lt(releaseQty)) {
            throw new OrderDomainError(
              "ALLOCATION_BALANCE_MISMATCH",
              `Cannot release ${releaseQty.toString()} from offer allocation balance ${beforeActive.toString()}.`,
            );
          }
          const released = await tx.availabilityOffer.updateMany({
            where: {
              id: offerId,
              quantityOrderedActive: { gte: releaseQty },
              version: offer.version,
            },
            data: {
              quantityOrderedActive: beforeActive.minus(releaseQty),
              version: { increment: 1 },
            },
          });
          if (released.count !== 1) {
            throw new OrderDomainError(
              "CONCURRENCY_CONFLICT",
              "Offer allocation changed during confirmation; retry.",
              { retryable: true },
            );
          }
        }
      }

      const remainingLines = keepIds
        ? await tx.orderItem.findMany({
            where: { purchaseOrderId: po.id },
            select: {
              id: true,
              quantityOrdered: true,
              quantityCancelled: true,
              availabilityOfferId: true,
              isCashPrice: true,
            },
          })
        : po.items
      const confirmable = remainingLines.filter((item) =>
        new Prisma.Decimal(item.quantityOrdered).gt(
          new Prisma.Decimal(item.quantityCancelled),
        ),
      )
      if (keepIds && !confirmable.length) {
        throw new OrderDomainError(
          "NOTHING_TO_CONFIRM",
          "Select at least one line to confirm.",
        )
      }

      // Credit period applies unless every confirmed line is a cash line.
      const allCash = confirmable.length > 0 && confirmable.every((item) => item.isCashPrice)
      if (!allCash && input.creditDays == null) {
        throw new OrderDomainError("VALIDATION", "Choose a credit period for the company.", {
          fieldErrors: { creditDays: "Choose a credit period." },
        })
      }

      const quantitySnapshot = (confirmable.length ? confirmable : po.items).map(
        (i) => ({
          id: i.id,
          quantityOrdered: i.quantityOrdered.toString(),
          quantityCancelled: i.quantityCancelled.toString(),
          availabilityOfferId: i.availabilityOfferId,
        }),
      )

      const claimed = await tx.purchaseOrder.updateMany({
        where: {
          id: po.id,
          supplierId: user.supplierId!,
          companyId: user.companyId,
          status: "SENT",
          version: po.version,
        },
        data: {
          status: "CONFIRMED",
          confirmedAt: now,
          creditDays: allCash ? null : input.creditDays,
          version: { increment: 1 },
        },
      });

      if (claimed.count !== 1) {
        const latest = await tx.purchaseOrder.findFirst({
          where: {
            id: po.id,
            supplierId: user.supplierId!,
            companyId: user.companyId,
          },
          select: { status: true },
        });
        if (latest?.status === "CANCELLED" || latest?.status === "PARTIALLY_CANCELLED") {
          throw new OrderDomainError(
            "INVALID_STATUS",
            "Purchase order was cancelled before confirmation.",
          );
        }
        if (latest?.status === "CONFIRMED") {
          throw new OrderDomainError(
            "CONCURRENCY_CONFLICT",
            "Another confirmation completed first; retry with a new key only if needed.",
            { retryable: false },
          );
        }
        throw new OrderDomainError(
          "CONCURRENCY_CONFLICT",
          "Purchase order changed during confirmation; retry.",
          { retryable: true },
        );
      }

      const confirmed = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id: po.id },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          confirmedAt: true,
          companyId: true,
          supplierId: true,
          items: {
            select: {
              id: true,
              quantityOrdered: true,
              quantityCancelled: true,
              availabilityOfferId: true,
              originalExpectedDeliveryAt: true,
            },
          },
        },
      });

      for (const before of quantitySnapshot) {
        const after = confirmed.items.find((i) => i.id === before.id);
        if (
          !after ||
          after.quantityOrdered.toString() !== before.quantityOrdered ||
          after.quantityCancelled.toString() !== before.quantityCancelled ||
          after.availabilityOfferId !== before.availabilityOfferId
        ) {
          throw new OrderDomainError(
            "CONCURRENCY_CONFLICT",
            "Order quantities changed unexpectedly during confirmation.",
            { retryable: true },
          );
        }
      }

      // Supplier already agreed the expected date, so schedule delivery now (one per day).
      const liveLines = confirmed.items.filter((i) =>
        new Prisma.Decimal(i.quantityOrdered).gt(i.quantityCancelled),
      )
      // Split-date orders need company schedule approval, so they are never auto-scheduled.
      const dayGroups = po.requiresScheduleApproval ? null : groupLinesByPlannedDay(
        liveLines.map((i) => ({ ...i, expectedAt: i.originalExpectedDeliveryAt })),
        todayCalendarDateInPortalTz(now),
      )
      for (const [day, lines] of dayGroups ?? []) {
        const deliveryId = createId()
        const plannedDeliveryAt = parseCalendarDateInput(day)!
        await tx.delivery.create({
          data: {
            id: deliveryId,
            purchaseOrderId: confirmed.id,
            companyId: confirmed.companyId,
            supplierId: confirmed.supplierId,
            status: "SCHEDULED",
            idempotencyKey: `${input.idempotencyKey}:auto:${day}`,
            plannedDeliveryAt,
            items: {
              create: lines.map((line) => ({
                id: createId(),
                orderItemId: line.id,
                quantityDelivered: new Prisma.Decimal(line.quantityOrdered).minus(line.quantityCancelled),
              })),
            },
          },
        })
        await writeAuditLog({
          tx,
          actorUserId: user.id,
          entityType: "Delivery",
          entityId: deliveryId,
          action: "DELIVERY_SCHEDULED",
          afterJson: {
            purchaseOrderId: confirmed.id,
            auto: true,
            plannedDeliveryAt: plannedDeliveryAt.toISOString(),
            lines: lines.map((line) => line.id),
          },
        })
      }

      const confirmedAt = confirmed.confirmedAt ?? now;
      const orderNumber = confirmed.orderNumber ?? confirmed.id;

      await writeAuditLog({
        tx,
        actorUserId: user.id,
        entityType: "PurchaseOrder",
        entityId: confirmed.id,
        action: "UPDATE",
        beforeJson: { status: "SENT" },
        afterJson: {
          event: "PURCHASE_ORDER_CONFIRMED",
          purchaseOrderId: confirmed.id,
          orderNumber,
          companyId: confirmed.companyId,
          supplierId: confirmed.supplierId,
          actorUserId: user.id,
          statusBefore: "SENT",
          statusAfter: "CONFIRMED",
          confirmedAt: confirmedAt.toISOString(),
          idempotencyKey: input.idempotencyKey,
          confirmedOrderItemIds: quantitySnapshot.map((item) => item.id),
          droppedLineCount: keepIds
            ? po.items.length - confirmable.length
            : 0,
        },
      });

      const recipientIds = await resolveCompanyOrderNotificationRecipients(tx, {
        companyId: confirmed.companyId,
        purchaseOrderId: confirmed.id,
      });

      for (const userId of recipientIds) {
        await createUserNotification({
          tx,
          userId,
          title: "Purchase order confirmed",
          body: `Supplier confirmed purchase order ${orderNumber}.`,
          entityType: "PurchaseOrder",
          entityId: confirmed.id,
        });
      }

      const result: ConfirmIdempotencyResult = {
        purchaseOrderId: confirmed.id,
        orderNumber,
        status: "CONFIRMED",
        confirmedAt: confirmedAt.toISOString(),
      };

      await completeConfirmIdempotency(tx, {
        scope: claim.scope,
        key: claim.key,
        requestHash: claim.requestHash,
        result,
        now,
      });

      return result;
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}

export async function confirmPurchaseOrderForUser(
  user: ProvisionedAppUser,
  raw: ConfirmOrderInput,
): Promise<ConfirmIdempotencyResult> {
  const parsed = confirmOrderInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new OrderDomainError("VALIDATION", "Invalid confirmation request.", {
      fieldErrors: Object.fromEntries(
        parsed.error.issues.map((i) => [i.path.join(".") || "form", i.message]),
      ),
    });
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= CONFIRM_MAX_TRANSIENT_ATTEMPTS; attempt++) {
    try {
      return await confirmOnce(user, parsed.data);
    } catch (error) {
      lastError = error;
      const retryable =
        (isOrderDomainError(error) && error.retryable) ||
        isTransientPrisma(error);
      if (!retryable || attempt === CONFIRM_MAX_TRANSIENT_ATTEMPTS) {
        throw error;
      }
    }
  }
  throw lastError;
}

export async function confirmPurchaseOrder(
  raw: ConfirmOrderInput,
): Promise<ConfirmIdempotencyResult> {
  const user = await requireSupplier();
  return confirmPurchaseOrderForUser(user, raw);
}
