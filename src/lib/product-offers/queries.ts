import "server-only";

import {
  requireStaffPermission,
  requireSupplier,
} from "@/lib/auth/guards";
import { prisma } from "@/lib/db";

import { PRODUCT_OFFER_PAGE_SIZE } from "./constants";
import { ProductOfferDomainError } from "./errors";
import { offerLineFacts } from "./line-match";

const itemSelect = {
  id: true,
  productId: true,
  proposedName: true,
  proposedBrandId: true,
  proposedBrandName: true,
  proposedBarcode: true,
  quantityOffered: true,
  unitPrice: true,
  currencyCode: true,
  deliveryImmediate: true,
  availableDate: true,
  product: { select: { id: true, name: true, sku: true } },
  proposedBrand: { select: { id: true, name: true } },
  media: { select: { id: true, contentType: true, byteSize: true } },
} as const;

function mapItem(
  item: {
    id: string;
    productId: string | null;
    proposedName: string | null;
    proposedBrandId: string | null;
    proposedBrandName: string | null;
    proposedBarcode: string | null;
    quantityOffered: { toString(): string } | null;
    unitPrice: { toString(): string } | null;
    currencyCode: string | null;
    deliveryImmediate: boolean;
    availableDate: Date | null;
    product: { id: string; name: string; sku: string | null } | null;
    proposedBrand: { id: string; name: string } | null;
    media: { id: string; contentType: string; byteSize: number } | null;
  },
) {
  return {
    id: item.id,
    productId: item.productId,
    title:
      item.product?.name ??
      item.proposedName ??
      "Untitled item",
    sku: item.product?.sku ?? null,
    brandName: item.proposedBrand?.name ?? item.proposedBrandName ?? null,
    barcode: item.proposedBarcode,
    quantityOffered: item.quantityOffered?.toString() ?? null,
    unitPrice: item.unitPrice?.toString() ?? null,
    currencyCode: item.currencyCode ?? "LKR",
    deliveryImmediate: item.deliveryImmediate,
    availableDate: item.availableDate,
    hasMedia: Boolean(item.media),
    kind: item.productId ? ("catalogue" as const) : ("new" as const),
  };
}

export async function listSupplierProductOffers(args?: {
  status?: string;
  page?: number;
}) {
  const user = await requireSupplier();
  if (!user.supplierId) {
    throw new ProductOfferDomainError("FORBIDDEN", "Supplier scope required.");
  }
  const page = Math.max(1, args?.page ?? 1);
  const status = args?.status?.trim() || null;
  const where = {
    companyId: user.companyId,
    supplierId: user.supplierId,
    ...(status ? { status: status as never } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.productOffer.count({ where }),
    prisma.productOffer.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * PRODUCT_OFFER_PAGE_SIZE,
      take: PRODUCT_OFFER_PAGE_SIZE,
      include: {
        items: { select: { id: true } },
        purchaseOrders: {
          select: { id: true, orderNumber: true, status: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    }),
  ]);
  return {
    page,
    pageCount: Math.max(1, Math.ceil(total / PRODUCT_OFFER_PAGE_SIZE)),
    total,
    status,
    items: rows.map((row) => ({
      id: row.id,
      status: row.status,
      createdAt: row.createdAt,
      validUntil: row.validUntil,
      itemCount: row.items.length,
      purchaseOrder: row.purchaseOrders[0]
        ? {
            id: row.purchaseOrders[0].id,
            orderNumber: row.purchaseOrders[0].orderNumber,
            status: row.purchaseOrders[0].status,
          }
        : null,
    })),
  };
}

export async function getSupplierProductOffer(productOfferId: string) {
  const user = await requireSupplier();
  if (!user.supplierId) {
    throw new ProductOfferDomainError("FORBIDDEN", "Supplier scope required.");
  }
  const offer = await prisma.productOffer.findFirst({
    where: {
      id: productOfferId,
      companyId: user.companyId,
      supplierId: user.supplierId,
    },
    include: {
      items: { select: itemSelect, orderBy: { createdAt: "asc" } },
      purchaseOrders: {
        select: { id: true, orderNumber: true, status: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
  if (!offer) {
    throw new ProductOfferDomainError("NOT_FOUND", "Offer not found.");
  }
  return {
    id: offer.id,
    status: offer.status,
    notes: offer.notes,
    createdAt: offer.createdAt,
    validUntil: offer.validUntil,
    items: offer.items.map(mapItem),
    purchaseOrder: offer.purchaseOrders[0]
      ? {
          id: offer.purchaseOrders[0].id,
          orderNumber: offer.purchaseOrders[0].orderNumber,
          status: offer.purchaseOrders[0].status,
        }
      : null,
  };
}

export async function listCompanyProductOffers(args?: {
  status?: string;
  page?: number;
}) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const page = Math.max(1, args?.page ?? 1);
  const status = args?.status?.trim() || null;
  const where = {
    companyId: user.companyId,
    ...(status ? { status: status as never } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.productOffer.count({ where }),
    prisma.productOffer.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * PRODUCT_OFFER_PAGE_SIZE,
      take: PRODUCT_OFFER_PAGE_SIZE,
      include: {
        supplier: { select: { id: true, name: true } },
        items: { select: { id: true } },
        purchaseOrders: {
          select: { id: true, orderNumber: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    }),
  ]);
  return {
    page,
    pageCount: Math.max(1, Math.ceil(total / PRODUCT_OFFER_PAGE_SIZE)),
    total,
    status,
    items: rows.map((row) => ({
      id: row.id,
      status: row.status,
      createdAt: row.createdAt,
      validUntil: row.validUntil,
      supplierName: row.supplier.name,
      itemCount: row.items.length,
      orderNumber: row.purchaseOrders[0]?.orderNumber ?? null,
      purchaseOrderId: row.purchaseOrders[0]?.id ?? null,
    })),
  };
}

export async function getCompanyProductOffer(productOfferId: string) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const offer = await prisma.productOffer.findFirst({
    where: { id: productOfferId, companyId: user.companyId },
    include: {
      supplier: { select: { id: true, name: true, supportsAllBrands: true } },
      items: { select: itemSelect, orderBy: { createdAt: "asc" } },
      purchaseOrders: {
        select: { id: true, orderNumber: true, status: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
  if (!offer) {
    throw new ProductOfferDomainError("NOT_FOUND", "Offer not found.");
  }
  // How each line matches our brands/items and this supplier's access (staff review only).
  const facts = await Promise.all(
    offer.items.map((item) =>
      offerLineFacts(prisma, { companyId: user.companyId, supplier: offer.supplier, item }),
    ),
  );
  return {
    id: offer.id,
    status: offer.status,
    notes: offer.notes,
    createdAt: offer.createdAt,
    validUntil: offer.validUntil,
    supplier: { id: offer.supplier.id, name: offer.supplier.name },
    items: offer.items.map((item, i) => ({ ...mapItem(item), facts: facts[i] })),
    purchaseOrder: offer.purchaseOrders[0]
      ? {
          id: offer.purchaseOrders[0].id,
          orderNumber: offer.purchaseOrders[0].orderNumber,
          status: offer.purchaseOrders[0].status,
        }
      : null,
  };
}

export async function loadOfferMediaForViewer(itemId: string) {
  const { isAuthorizationError } = await import("@/lib/auth/errors");

  try {
    const supplier = await requireSupplier();
    if (!supplier.supplierId) {
      throw new ProductOfferDomainError("NOT_FOUND", "Media not found.");
    }
    const media = await prisma.productOfferMedia.findFirst({
      where: {
        productOfferItemId: itemId,
        companyId: supplier.companyId,
        supplierId: supplier.supplierId,
      },
    });
    if (!media) {
      throw new ProductOfferDomainError("NOT_FOUND", "Media not found.");
    }
    return media;
  } catch (error) {
    if (!isAuthorizationError(error)) throw error;
  }

  const staff = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const media = await prisma.productOfferMedia.findFirst({
    where: {
      productOfferItemId: itemId,
      companyId: staff.companyId,
    },
  });
  if (!media) {
    throw new ProductOfferDomainError("NOT_FOUND", "Media not found.");
  }
  return media;
}
