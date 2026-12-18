import "server-only";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { parseCalendarDateInput } from "@/lib/dates";
import { createId } from "@/lib/id";
import { boardSendBatchNote } from "@/lib/osf-board/send-batch";
import { confirmRequirementInTransaction } from "@/lib/requirements/mutations";
import {
  distributeRequirementInTransaction,
  type DistributeRecipient,
} from "@/lib/requests/distribute-core";
import { RESERVE_TTL_MS } from "@/lib/requests/constants";
import { RequestDomainError } from "@/lib/requests/errors";
import { isSupplierLinkedToCosmo } from "@/lib/suppliers/cosmo-link";

/** Default supplier response window for OSF board sends (same length as reserve TTL). */
export const OSF_BOARD_DEFAULT_RESPONSE_DEADLINE_MS = RESERVE_TTL_MS;

const allocationSchema = z.object({
  workingItemId: z.string().min(1).max(128),
  supplierId: z.string().min(1).max(128),
  quantity: z.string().regex(/^[1-9]\d{0,13}(?:\.\d{1,4})?$/),
});

const payloadSchema = z.object({
  allocations: z.array(allocationSchema).min(1).max(100),
  responseDeadline: z.iso.datetime().optional(),
  /** YYYY-MM-DD; the delivery day we expect from suppliers. */
  expectedDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Board items where suppliers are asked for an optional cash price. */
  cashPriceWorkingItemIds: z.array(z.string().min(1).max(128)).max(100).optional(),
});

/**
 * Create confirmed requirements from OSF board allocations and send SupplierRequests.
 * Groups by brand; one request per supplier per brand batch.
 */
export async function sendOsfBoardRequests(raw: unknown) {
  const actor = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new RequestDomainError("VALIDATION", "Invalid board allocations.");
  }

  const workingIds = [...new Set(parsed.data.allocations.map((row) => row.workingItemId))];
  const items = await prisma.osfWorkingItem.findMany({
    where: { companyId: actor.companyId, id: { in: workingIds } },
    select: {
      id: true,
      sku: true,
      name: true,
      brandId: true,
      brandName: true,
      productId: true,
      reorderQty: true,
    },
  });
  if (items.length !== workingIds.length) {
    throw new RequestDomainError("NOT_FOUND", "One or more OSF board items were not found.");
  }
  const byId = new Map(items.map((item) => [item.id, item]));

  for (const row of parsed.data.allocations) {
    const item = byId.get(row.workingItemId)!;
    if (!item.brandId || !item.productId) {
      throw new RequestDomainError(
        "VALIDATION",
        `Board item ${item.sku} is missing a brand or product link.`,
      );
    }
    if (new Prisma.Decimal(row.quantity).greaterThan(item.reorderQty)) {
      throw new RequestDomainError(
        "VALIDATION",
        `Quantity for ${item.sku} exceeds reorder qty ${item.reorderQty.toString()}.`,
      );
    }
  }

  const supplierIds = [...new Set(parsed.data.allocations.map((row) => row.supplierId))];
  const suppliers = await prisma.supplier.findMany({
    where: { companyId: actor.companyId, id: { in: supplierIds }, status: "ACTIVE" },
    select: { id: true, name: true, externalId: true },
  });
  if (suppliers.length !== supplierIds.length) {
    throw new RequestDomainError("VALIDATION", "One or more suppliers are inactive or missing.");
  }
  if (!suppliers.every(isSupplierLinkedToCosmo)) {
    throw new RequestDomainError("VALIDATION", "Link every supplier to Cosmo OS before sending requests.");
  }
  const supplierName = new Map(suppliers.map((row) => [row.id, row.name]));

  // Group allocations by brand
  type Line = { workingItemId: string; productId: string; supplierId: string; quantity: Prisma.Decimal; sku: string; name: string };
  const byBrand = new Map<string, { brandName: string; lines: Line[] }>();
  for (const row of parsed.data.allocations) {
    const item = byId.get(row.workingItemId)!;
    const brandId = item.brandId!;
    const group = byBrand.get(brandId) ?? { brandName: item.brandName, lines: [] };
    group.lines.push({
      workingItemId: item.id,
      productId: item.productId!,
      supplierId: row.supplierId,
      quantity: new Prisma.Decimal(row.quantity),
      sku: item.sku,
      name: item.name,
    });
    byBrand.set(brandId, group);
  }

  // Board send has no deadline picker yet — default to 7×24h UTC so suppliers see a date.
  const sentAt = new Date();
  const deadline = parsed.data.responseDeadline
    ? new Date(parsed.data.responseDeadline)
    : new Date(sentAt.getTime() + OSF_BOARD_DEFAULT_RESPONSE_DEADLINE_MS);
  const expectedDeliveryAt = parsed.data.expectedDeliveryDate
    ? parseCalendarDateInput(parsed.data.expectedDeliveryDate)
    : null;
  if (parsed.data.expectedDeliveryDate && !expectedDeliveryAt) {
    throw new RequestDomainError("VALIDATION", "Invalid expected delivery date.");
  }
  // One Send click → one supplier-facing batch (still brand-scoped rows under the hood).
  const cashPriceItemIds = new Set(parsed.data.cashPriceWorkingItemIds ?? []);
  const sendBatchId = createId();
  const batchNote = boardSendBatchNote(sendBatchId);

  return prisma.$transaction(async (tx) => {
    const requestIds: string[] = [];
    for (const [brandId, group] of byBrand) {
      const productIds = [...new Set(group.lines.map((line) => line.productId))];
      // Plan = the real need, not the sum of asks. Sending the same item to two
      // suppliers (58 each) still plans 58, so ordering from both needs the
      // above-plan approval.
      const plannedByProduct = new Map<string, Prisma.Decimal>();
      for (const line of group.lines) {
        const current = plannedByProduct.get(line.productId);
        plannedByProduct.set(
          line.productId,
          current ? Prisma.Decimal.max(current, line.quantity) : line.quantity,
        );
      }

      const requirement = await tx.requirement.create({
        data: {
          id: createId(),
          companyId: actor.companyId,
          brandId,
          status: "DRAFT",
          title: `OSF board · ${group.brandName}`,
          notes: batchNote,
          items: {
            create: productIds.map((productId) => ({
              id: createId(),
              productId,
              quantityPlanned: plannedByProduct.get(productId)!,
            })),
          },
        },
        select: {
          id: true,
          items: { select: { id: true, productId: true, quantityPlanned: true, product: { select: { id: true, name: true, sku: true, priorityStatus: true } } } },
        },
      });

      await confirmRequirementInTransaction(tx, {
        requirementId: requirement.id,
        companyId: actor.companyId,
        actorUserId: actor.id,
      });

      const previewItems = requirement.items.map((item) => ({
        id: item.id,
        quantityPlanned: item.quantityPlanned.toString(),
        product: item.product,
      }));
      const itemIdByProduct = new Map(requirement.items.map((item) => [item.productId, item.id]));

      const recipientsMap = new Map<string, DistributeRecipient>();
      for (const line of group.lines) {
        const requirementItemId = itemIdByProduct.get(line.productId)!;
        const recipient = recipientsMap.get(line.supplierId) ?? {
          id: line.supplierId,
          name: supplierName.get(line.supplierId) ?? line.supplierId,
          items: [],
        };
        const existing = recipient.items.find((entry) => entry.requirementItemId === requirementItemId);
        if (existing) {
          existing.quantityRequested = existing.quantityRequested.plus(line.quantity);
        } else {
          recipient.items.push({
            requirementItemId,
            productId: line.productId,
            quantityRequested: line.quantity,
          });
        }
        recipientsMap.set(line.supplierId, recipient);
      }

      const result = await distributeRequirementInTransaction(tx, {
        actor,
        requirementId: requirement.id,
        brandId,
        brandName: group.brandName,
        mode: "SELECTED",
        items: previewItems,
        recipients: [...recipientsMap.values()],
        responseDeadline: deadline,
        expectedDeliveryAt,
        now: sentAt,
      });
      requestIds.push(...result.requestIds);
      const cashProductIds = group.lines
        .filter((line) => cashPriceItemIds.has(line.workingItemId))
        .map((line) => line.productId);
      if (cashProductIds.length) {
        await tx.requestItem.updateMany({
          where: { supplierRequestId: { in: result.requestIds }, productId: { in: cashProductIds } },
          data: { cashPriceRequested: true },
        });
      }
    }
    return { requestIds, count: requestIds.length, sendBatchId };
  }, { timeout: 20_000 });
}
