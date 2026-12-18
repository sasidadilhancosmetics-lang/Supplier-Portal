import "server-only";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import {
  formatBoardSendBrandLabel,
  resolveBoardSendGroup,
  rollupBoardSendBatchStatus,
} from "@/lib/osf-board/send-batch";
import { approvedProductPhoto } from "@/lib/supplier/catalogue-image";

import { REQUEST_PAGE_SIZE } from "./constants";
import { RequestDomainError } from "./errors";
import { expireOfferIfNeeded } from "./availability";
import { readAvailabilitySplits } from "./availability-splits";
import { requestReference } from "./reference";
import { reserveNeedsExpiring } from "./reserve";
import { isOfferNotSelected } from "./closure-reasons";
import { supplierRequestListQuerySchema } from "./schema";

/** Compare-board link covering every brand requirement of one send. */
export function compareHref(requirementIds: string[]) {
  const [first, ...rest] = requirementIds
  if (!first) return null
  return `/staff/requests/compare/${first}${rest.length ? `?with=${rest.join(",")}` : ""}`
}

/** Company review of sent supplier requests and availability. */
export async function listCompanySupplierRequests(rawQuery: {
  status?: string;
  page?: string | number;
}) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const parsed = supplierRequestListQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new RequestDomainError("VALIDATION", "Invalid filters.");
  }

  // A request whose every PO was cancelled is finished: list it under Cancelled only.
  const poStatusIn = (status: object) => ({
    items: { some: { availabilityOffer: { orderItems: { some: { purchaseOrder: { status } } } } } },
  });
  const poCancelled = {
    AND: [poStatusIn("CANCELLED" as never), { NOT: poStatusIn({ not: "CANCELLED" } as never) }],
  };
  const statusFilter = parsed.data.status
    ? { status: parsed.data.status as never }
    : {};
  const where =
    parsed.data.status === "CANCELLED"
      ? { companyId: user.companyId, OR: [statusFilter, poCancelled] }
      : { companyId: user.companyId, ...statusFilter, NOT: poCancelled };

  const [total, rows] = await prisma.$transaction([
    prisma.supplierRequest.count({ where }),
    prisma.supplierRequest.findMany({
      where,
      orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
      skip: (parsed.data.page - 1) * REQUEST_PAGE_SIZE,
      take: REQUEST_PAGE_SIZE * 3,
      select: {
        id: true,
        createdAt: true,
        status: true,
        responseDeadline: true,
        sentAt: true,
        respondedAt: true,
        requirementId: true,
        brand: { select: { name: true } },
        supplier: { select: { id: true, name: true } },
        requirement: { select: { id: true, title: true, notes: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);

  // Show PO-cancelled requests as Cancelled (they are only listed on that tab).
  const poCancelledIds =
    parsed.data.status === "CANCELLED" && rows.length
      ? new Set(
          (
            await prisma.supplierRequest.findMany({
              where: { companyId: user.companyId, id: { in: rows.map((r) => r.id) }, ...poCancelled },
              select: { id: true },
            })
          ).map((r) => r.id),
        )
      : new Set<string>()
  for (const row of rows) if (poCancelledIds.has(row.id)) row.status = "CANCELLED"

  type ListRow = {
    id: string;
    reference: string | null;
    status: string;
    brandName: string;
    brandNames: string[];
    supplier: { id: string; name: string };
    itemCount: number;
    responseDeadline: Date | null;
    sentAt: Date | null;
    respondedAt: Date | null;
    href: string;
    requirementIds: Set<string>;
  };

  const grouped = new Map<string, ListRow>();
  for (const row of rows) {
    const resolved = resolveBoardSendGroup({
      id: row.id,
      sentAt: row.sentAt,
      requirement: row.requirement,
    });
    // One board send to two suppliers → two cards.
    const groupKey = resolved.batchId
      ? `${resolved.groupKey}:supplier:${row.supplier.id}`
      : resolved.groupKey;
    const href = resolved.batchId
      ? `/staff/requests/batch/${encodeURIComponent(resolved.batchId)}?supplierId=${encodeURIComponent(row.supplier.id)}`
      : `/staff/requests/${row.id}`;
    const existing = grouped.get(groupKey);
    if (!existing) {
      grouped.set(groupKey, {
        id: resolved.batchId ? `batch:${resolved.batchId}:${row.supplier.id}` : row.id,
        reference: resolved.batchId ? null : requestReference(row),
        status: row.status,
        brandName: row.brand.name,
        brandNames: [row.brand.name],
        supplier: row.supplier,
        itemCount: row._count.items,
        responseDeadline: row.responseDeadline,
        sentAt: row.sentAt,
        respondedAt: row.respondedAt,
        href,
        requirementIds: new Set([row.requirementId]),
      });
      continue;
    }
    existing.brandNames.push(row.brand.name);
    existing.requirementIds.add(row.requirementId);
    existing.itemCount += row._count.items;
    existing.status = rollupBoardSendBatchStatus([existing.status, row.status]);
    if (
      row.responseDeadline &&
      (!existing.responseDeadline ||
        row.responseDeadline < existing.responseDeadline)
    ) {
      existing.responseDeadline = row.responseDeadline;
    }
    if (row.sentAt && (!existing.sentAt || row.sentAt > existing.sentAt)) {
      existing.sentAt = row.sentAt;
    }
  }

  const items = [...grouped.values()].slice(0, REQUEST_PAGE_SIZE).map((row) => ({
    id: row.id,
    reference: row.reference,
    status: row.status,
    brandName: formatBoardSendBrandLabel(row.brandNames),
    supplier: row.supplier,
    itemCount: row.itemCount,
    responseDeadline: row.responseDeadline,
    sentAt: row.sentAt,
    respondedAt: row.respondedAt,
    href: row.href,
    // One compare board per send: extra brand requirements ride along in ?with=.
    compareRequirementId: [...row.requirementIds][0] ?? null,
    compareHref: compareHref([...row.requirementIds]),
  }));

  return {
    items,
    total,
    page: parsed.data.page,
    pageSize: REQUEST_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / REQUEST_PAGE_SIZE)),
    status: parsed.data.status ?? null,
  };
}

export async function getCompanySupplierRequest(supplierRequestId: string) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const request = await prisma.supplierRequest.findFirst({
    where: { id: supplierRequestId, companyId: user.companyId },
    include: {
      brand: { select: { id: true, name: true } },
      supplier: { select: { id: true, name: true, status: true } },
      requirement: {
        select: {
          id: true,
          title: true,
          _count: { select: { supplierRequests: true } },
          items: {
            select: {
              id: true,
              quantityPlanned: true,
              productId: true,
            },
          },
        },
      },
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              priorityStatus: true,
              unitOfMeasure: true,
              catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
            },
          },
          availabilityOffer: {
            include: { priceAgreement: true },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!request) {
    throw new RequestDomainError("NOT_FOUND", "Request not found.");
  }

  const now = new Date();
  const lines = [];
  for (const item of request.items) {
    const agreement = item.availabilityOffer?.priceAgreement ?? null;
    let offer = item.availabilityOffer;
    if (offer && reserveNeedsExpiring(offer, now)) {
      const expired = await expireOfferIfNeeded(offer.id, offer.supplierId);
      offer = expired
        ? {
            ...offer,
            status: expired.status,
            version: expired.version,
            reservedAt: expired.reservedAt,
            reserveExpiresAt: expired.reserveExpiresAt,
            quantityDeclared: expired.quantityDeclared,
            quantityOrderedActive: expired.quantityOrderedActive,
            unitPrice: expired.unitPrice,
            cashPrice: expired.cashPrice,
            availableDate: expired.availableDate,
            notes: expired.notes,
          }
        : offer;
    }

    const required = Number(item.quantityRequested);
    const declared =
      offer && (offer.status === "SUBMITTED" || offer.status === "EXPIRED")
        ? Number(offer.quantityDeclared)
        : null;
    const ordered = offer ? Number(offer.quantityOrderedActive) : 0;
    const reserveValid =
      offer?.status === "SUBMITTED" &&
      offer.reserveExpiresAt &&
      offer.reserveExpiresAt.getTime() > now.getTime();
    const remainingAllocatable =
      reserveValid && declared !== null
        ? Math.max(0, declared - ordered)
        : 0;
    const shortage =
      declared === null
        ? required
        : offer?.status === "NOT_AVAILABLE"
          ? required
          : Math.max(0, required - declared);

    const { catalogueMedia, ...product } = item.product;
    lines.push({
      id: item.id,
      quantityRequested: item.quantityRequested.toString(),
      product: { ...product, photo: approvedProductPhoto(product.sku, catalogueMedia) },
      offer: offer
        ? {
            id: offer.id,
            status: offer.status,
            quantityDeclared: offer.quantityDeclared.toString(),
            quantityOrderedActive: offer.quantityOrderedActive.toString(),
            unitPrice: offer.unitPrice?.toString() ?? null,
            cashPrice: offer.cashPrice?.toString() ?? null,
            availableDate: offer.availableDate,
            splits: readAvailabilitySplits(offer.availableSplits),
            reservedAt: offer.reservedAt,
            reserveExpiresAt: offer.reserveExpiresAt,
            notes: offer.notes,
            notSelected: isOfferNotSelected(offer),
            priceAgreement: agreement
              ? {
                  status: agreement.status,
                  unitPrice: agreement.unitPrice.toString(),
                  version: agreement.version,
                }
              : null,
          }
        : null,
      remainingAllocatable: remainingAllocatable.toString(),
      shortage: shortage.toString(),
      reserveValid: Boolean(reserveValid),
    });
  }

  // POs made (fully or partly) from this request, for follow-up by ref.
  const purchaseOrders = await prisma.purchaseOrder.findMany({
    where: {
      companyId: user.companyId,
      items: { some: { availabilityOffer: { requestItem: { supplierRequestId: request.id } } } },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, orderNumber: true, status: true, cancelReason: true },
  });

  return {
    id: request.id,
    reference: requestReference(request),
    purchaseOrders,
    status: request.status,
    responseDeadline: request.responseDeadline,
    expectedDeliveryAt: request.expectedDeliveryAt,
    sentAt: request.sentAt,
    respondedAt: request.respondedAt,
    brand: request.brand,
    supplier: request.supplier,
    requirement: request.requirement,
    cancelReason: request.cancelReason,
    lines,
  };
}
