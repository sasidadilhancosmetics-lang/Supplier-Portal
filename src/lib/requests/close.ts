import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { createId } from "@/lib/id";
import { createUserNotification } from "@/lib/notifications";
import { lockAvailabilityOffersForUpdate } from "@/lib/orders/locks";

import {
  OFFER_NOT_SELECTED_REASON,
  REQUEST_WITHDRAWN_REASON,
} from "./closure-reasons";
import { RequestDomainError } from "./errors";

/**
 * Company decisions (Dec 2026):
 * - Offers that were not picked are closed only by an explicit staff action
 *   ("Close other offers"); never automatically.
 * - Unanswered requests are withdrawn only by an explicit staff action; the
 *   response deadline does not auto-expire anything.
 *
 * Closing never touches an offer with active ordered qty (it is part of a PO)
 * and never moves reserve timestamps.
 */

type Tx = Prisma.TransactionClient;

async function notifySupplier(
  tx: Tx,
  args: { companyId: string; supplierId: string; title: string; body: string; requestId: string },
) {
  const users = await tx.user.findMany({
    where: {
      supplierId: args.supplierId,
      companyId: args.companyId,
      role: "SUPPLIER",
      isActive: true,
    },
    select: { id: true },
  });
  for (const user of users) {
    await createUserNotification({
      tx,
      userId: user.id,
      title: args.title,
      body: args.body,
      entityType: "SupplierRequest",
      entityId: args.requestId,
    });
  }
}

/** Cancel offers that are still open and have nothing ordered. Returns closed ids. */
async function cancelOpenOffers(
  tx: Tx,
  args: { offerIds: string[]; actorUserId: string; reason: string; now: Date },
) {
  if (!args.offerIds.length) return [] as string[];
  await lockAvailabilityOffersForUpdate(tx, args.offerIds);
  const offers = await tx.availabilityOffer.findMany({
    where: { id: { in: args.offerIds } },
    orderBy: { id: "asc" },
  });
  const closed: string[] = [];
  for (const offer of offers) {
    const open = offer.status === "SUBMITTED" || offer.status === "EXPIRED" || offer.status === "DRAFT";
    if (!open || !offer.quantityOrderedActive.isZero()) continue;
    const updated = await tx.availabilityOffer.updateMany({
      where: { id: offer.id, version: offer.version, quantityOrderedActive: 0 },
      data: {
        status: "CANCELLED",
        cancelledAt: args.now,
        cancelReason: args.reason,
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1) {
      throw new RequestDomainError("STALE_VERSION", "An offer changed while closing. Reload and try again.");
    }
    await tx.availabilityChange.create({
      data: {
        id: createId(),
        availabilityOfferId: offer.id,
        actorUserId: args.actorUserId,
        changeType: "RESERVE_CANCELLED",
        statusBefore: offer.status,
        statusAfter: "CANCELLED",
        quantityDeclaredBefore: offer.quantityDeclared,
        quantityDeclaredAfter: offer.quantityDeclared,
      },
    });
    closed.push(offer.id);
  }
  return closed;
}

/**
 * Close the open offers on the given request lines ("not selected this time").
 * Lines with ordered qty, or already closed, are skipped and reported.
 */
export async function closeNotSelectedOffers(raw: { requestItemIds: string[] }) {
  const user = await requireStaffPermission("ALLOCATE_ORDER");
  const ids = [...new Set((raw.requestItemIds ?? []).map((id) => String(id).trim()).filter(Boolean))];
  if (!ids.length || ids.length > 200) {
    throw new RequestDomainError("VALIDATION", "Select between 1 and 200 offers to close.");
  }

  const items = await prisma.requestItem.findMany({
    where: { id: { in: ids }, companyId: user.companyId },
    select: {
      id: true,
      supplierId: true,
      supplierRequestId: true,
      product: { select: { name: true } },
      availabilityOffer: { select: { id: true } },
    },
  });
  // Cross-company ids look the same as missing ones.
  if (items.length !== ids.length) {
    throw new RequestDomainError("NOT_FOUND", "Offer not found.");
  }

  const now = new Date();
  return prisma.$transaction(
    async (tx) => {
      const offerIds = items
        .map((item) => item.availabilityOffer?.id)
        .filter((id): id is string => Boolean(id));
      const closed = new Set(
        await cancelOpenOffers(tx, {
          offerIds,
          actorUserId: user.id,
          reason: OFFER_NOT_SELECTED_REASON,
          now,
        }),
      );

      if (closed.size === 0) {
        return { closedCount: 0, skippedCount: ids.length };
      }
      const closedItems = items.filter(
        (item) => item.availabilityOffer && closed.has(item.availabilityOffer.id),
      );
      const bySupplier = new Map<string, typeof closedItems>();
      for (const item of closedItems) {
        bySupplier.set(item.supplierId, [...(bySupplier.get(item.supplierId) ?? []), item]);
      }
      for (const [supplierId, rows] of bySupplier) {
        const names = rows.map((row) => row.product.name);
        await notifySupplier(tx, {
          companyId: user.companyId,
          supplierId,
          requestId: rows[0].supplierRequestId,
          title: "Not selected this time",
          body:
            names.length === 1
              ? `Thanks for your offer on ${names[0]}. It was not selected this time.`
              : `Thanks for your offers on ${names.length} items. They were not selected this time.`,
        });
      }

      await writeAuditLog({
        tx,
        actorUserId: user.id,
        entityType: "SupplierRequest",
        entityId: closedItems[0].supplierRequestId,
        action: "UPDATE",
        afterJson: {
          event: "AVAILABILITY_OFFERS_NOT_SELECTED",
          requestItemIds: ids,
          closedOfferIds: [...closed],
          at: now.toISOString(),
        },
      });

      return { closedCount: closed.size, skippedCount: ids.length - closed.size };
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}

/**
 * Withdraw a supplier request (typically one the supplier never answered).
 * The request becomes CLOSED; open offers with nothing ordered are cancelled.
 * Purchase orders already created from it are not affected.
 */
export async function withdrawSupplierRequest(raw: { supplierRequestId: string }) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const requestId = String(raw.supplierRequestId ?? "").trim();
  if (!requestId) throw new RequestDomainError("VALIDATION", "Request is required.");

  const request = await prisma.supplierRequest.findFirst({
    where: { id: requestId, companyId: user.companyId },
    select: {
      id: true,
      status: true,
      supplierId: true,
      brand: { select: { name: true } },
      items: { select: { availabilityOffer: { select: { id: true } } } },
    },
  });
  if (!request) throw new RequestDomainError("NOT_FOUND", "Request not found.");
  if (request.status === "CLOSED" || request.status === "CANCELLED") {
    throw new RequestDomainError("INVALID_STATUS", "This request is already closed.");
  }

  const now = new Date();
  return prisma.$transaction(
    async (tx) => {
      const updated = await tx.supplierRequest.updateMany({
        where: { id: request.id, status: request.status },
        data: { status: "CLOSED", cancelledAt: now, cancelReason: REQUEST_WITHDRAWN_REASON },
      });
      if (updated.count !== 1) {
        throw new RequestDomainError("STALE_VERSION", "The request changed. Reload and try again.");
      }
      const closed = await cancelOpenOffers(tx, {
        offerIds: request.items
          .map((item) => item.availabilityOffer?.id)
          .filter((id): id is string => Boolean(id)),
        actorUserId: user.id,
        reason: REQUEST_WITHDRAWN_REASON,
        now,
      });

      await notifySupplier(tx, {
        companyId: user.companyId,
        supplierId: request.supplierId,
        requestId: request.id,
        title: "Request closed",
        body: `The company closed the ${request.brand.name} request. No reply is needed.`,
      });
      await writeAuditLog({
        tx,
        actorUserId: user.id,
        entityType: "SupplierRequest",
        entityId: request.id,
        action: "UPDATE",
        beforeJson: { status: request.status },
        afterJson: {
          event: "SUPPLIER_REQUEST_WITHDRAWN",
          status: "CLOSED",
          closedOfferIds: closed,
          at: now.toISOString(),
        },
      });
      return { id: request.id, closedOfferCount: closed.length };
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}
