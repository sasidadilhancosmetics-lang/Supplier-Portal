import "server-only";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { loadRequirementCoverage } from "@/lib/orders/coverage";
import { isOrderablePriceStatus } from "@/lib/pricing/status";
import { approvedProductPhoto } from "@/lib/supplier/catalogue-image";

import { readAvailabilitySplits } from "./availability-splits";
import { isOfferNotSelected } from "./closure-reasons";
import { supplierResponseState, type SupplierResponseState } from "./comparison-state";
import { RequestDomainError } from "./errors";


export type ComparisonSupplierRow = {
  requestItemId: string;
  supplierRequestId: string;
  supplier: { id: string; name: string };
  state: SupplierResponseState;
  quantityRequested: string;
  quantityDeclared: string | null;
  quantityOrderedActive: string;
  remainingAllocatable: string;
  offerId: string | null;
  unitPrice: string | null;
  /** Supplier's optional cash price. */
  cashPrice: string | null;
  priceIsAgreed: boolean;
  priceAgreementStatus: string | null;
  availableDate: Date | null;
  hasSplits: boolean;
  splits: { quantity: string; date: string }[];
  reserveExpiresAt: Date | null;
  notes: string | null;
  isLowestPrice: boolean;
  /** Offer comes from a different request than the one being reviewed. */
  otherRequest: boolean;
};

const requestItemSelect = {
  id: true,
  quantityRequested: true,
  supplierRequest: {
    select: {
      id: true,
      status: true,
      responseDeadline: true,
      supplier: { select: { id: true, name: true } },
    },
  },
  availabilityOffer: {
    select: {
      id: true,
      status: true,
      cancelReason: true,
      quantityDeclared: true,
      quantityOrderedActive: true,
      unitPrice: true,
      cashPrice: true,
      availableDate: true,
      availableSplits: true,
      reserveExpiresAt: true,
      notes: true,
      priceAgreement: { select: { status: true, unitPrice: true } },
    },
  },
} as const

/**
 * Side-by-side view of every supplier asked for the same items in one
 * requirement (one board send per brand, or one OSF distribution).
 * Company-scoped; staff only. Never visible to suppliers.
 */
export async function getRequirementComparison(requirementId: string) {
  const user = await requireStaffPermission("ALLOCATE_ORDER");
  const requirement = await prisma.requirement.findFirst({
    where: { id: requirementId, companyId: user.companyId },
    select: {
      id: true,
      title: true,
      brand: { select: { id: true, name: true } },
      items: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          quantityPlanned: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              unitOfMeasure: true,
              catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
            },
          },
          requestItems: {
            where: { companyId: user.companyId },
            orderBy: { createdAt: "asc" },
            select: requestItemSelect,
          },
        },
      },
      supplierRequests: {
        where: { companyId: user.companyId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          status: true,
          sentAt: true,
          respondedAt: true,
          responseDeadline: true,
          supplier: { select: { id: true, name: true } },
        },
      },
    },
  });
  if (!requirement) {
    throw new RequestDomainError("NOT_FOUND", "Requirement not found.");
  }

  const coverage = await loadRequirementCoverage(
    prisma as never,
    requirement.items.map((item) => item.id),
  );
  const now = Date.now();

  // Live offers for the same products from other requests (other suppliers, other sends).
  const now0 = new Date()
  const extraRequestItems = await prisma.requestItem.findMany({
    where: {
      companyId: user.companyId,
      productId: { in: requirement.items.map((item) => item.product.id) },
      supplierRequest: { requirementId: { not: requirement.id }, status: { in: ["NEW", "PARTIALLY_RESPONDED", "RESPONDED"] } },
      availabilityOffer: {
        OR: [
          { status: "SUBMITTED", reserveExpiresAt: { gt: now0 } },
          { quantityOrderedActive: { gt: 0 } },
        ],
      },
    },
    orderBy: { createdAt: "asc" },
    select: { ...requestItemSelect, productId: true },
  })

  const items = requirement.items.map((item) => {
    const own = item.requestItems.map((ri) => ({ ri, otherRequest: false }))
    const others = extraRequestItems
      .filter((ri) => ri.productId === item.product.id)
      .map((ri) => ({ ri, otherRequest: true }))
    const rows: ComparisonSupplierRow[] = [...own, ...others].map(({ ri, otherRequest }) => {
      const offer = ri.availabilityOffer;
      const reserveLive = Boolean(
        offer?.status === "SUBMITTED" && offer.reserveExpiresAt && offer.reserveExpiresAt.getTime() > now,
      );
      const ordered = offer ? Number(offer.quantityOrderedActive) : 0;
      const declared =
        offer && (offer.status === "SUBMITTED" || offer.status === "EXPIRED" || offer.status === "CANCELLED")
          ? offer.quantityDeclared.toString()
          : null;
      const agreed = offer?.priceAgreement && isOrderablePriceStatus(offer.priceAgreement.status);
      const remaining =
        reserveLive && offer ? Math.max(0, Number(offer.quantityDeclared) - ordered) : 0;
      return {
        requestItemId: ri.id,
        supplierRequestId: ri.supplierRequest.id,
        supplier: ri.supplierRequest.supplier,
        state: supplierResponseState({
          requestStatus: ri.supplierRequest.status,
          offerStatus: offer?.status ?? null,
          notSelected: isOfferNotSelected(offer),
          quantityOrderedActive: ordered,
          reserveLive,
        }),
        quantityRequested: ri.quantityRequested.toString(),
        quantityDeclared: declared,
        quantityOrderedActive: offer ? offer.quantityOrderedActive.toString() : "0",
        remainingAllocatable: String(remaining),
        offerId: offer?.id ?? null,
        unitPrice: agreed
          ? offer!.priceAgreement!.unitPrice.toString()
          : offer?.priceAgreement?.unitPrice.toString() ?? offer?.unitPrice?.toString() ?? null,
        cashPrice: offer?.cashPrice?.toString() ?? null,
        priceIsAgreed: Boolean(agreed),
        priceAgreementStatus: offer?.priceAgreement?.status ?? null,
        availableDate: offer?.availableDate ?? null,
        hasSplits: offer?.availableSplits != null,
        splits: offer ? readAvailabilitySplits(offer.availableSplits) : [],
        reserveExpiresAt: offer?.reserveExpiresAt ?? null,
        notes: offer?.notes ?? null,
        isLowestPrice: false,
        otherRequest,
      };
    });

    // Lowest price among suppliers still offering (or already ordered).
    const priced = rows.filter(
      (row) => (row.state === "OFFERED" || row.state === "ORDERED") && row.unitPrice,
    );
    if (priced.length > 1) {
      const min = Math.min(...priced.map((row) => Number(row.unitPrice)));
      for (const row of priced) row.isLowestPrice = Number(row.unitPrice) === min;
    }

    const cov = coverage.get(item.id);
    // Orders already placed on this product through other requests also cover the need.
    const orderedElsewhere = rows
      .filter((row) => row.otherRequest)
      .reduce((sum, row) => sum + Number(row.quantityOrderedActive), 0);
    const netOrdered = Number(cov?.netOrdered ?? 0) + orderedElsewhere;
    const remainingPlan = Math.max(0, Number(cov?.remainingPlan ?? item.quantityPlanned) - orderedElsewhere);
    const { catalogueMedia, ...product } = item.product;
    return {
      requirementItemId: item.id,
      product: { ...product, photo: approvedProductPhoto(product.sku, catalogueMedia) },
      quantityPlanned: item.quantityPlanned.toString(),
      netOrdered: String(netOrdered),
      remainingPlan: String(remainingPlan),
      suppliers: rows,
    };
  });

  const requests = requirement.supplierRequests.map((request) => {
    const rows = items.flatMap((item) =>
      item.suppliers.filter((row) => row.supplierRequestId === request.id),
    );
    return {
      ...request,
      deadlinePassed: Boolean(request.responseDeadline && request.responseDeadline.getTime() <= now),
      noResponseCount: rows.filter((row) => row.state === "NO_RESPONSE").length,
      itemCount: rows.length,
    };
  });

  return {
    id: requirement.id,
    title: requirement.title,
    brand: requirement.brand,
    items,
    requests,
  };
}
