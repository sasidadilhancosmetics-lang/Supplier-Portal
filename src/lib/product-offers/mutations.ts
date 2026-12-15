import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { writeAuditLog } from "@/lib/audit";
import {
  requireStaffPermission,
  requireSupplier,
} from "@/lib/auth/guards";
import { parseCalendarDateInput } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createId } from "@/lib/id";
import { createUserNotification } from "@/lib/notifications";
import { createPurchaseOrderWithUniqueNumber } from "@/lib/orders/order-number";
import {
  COSMO_LINK_REQUIRED_MESSAGE,
  isSupplierLinkedToCosmo,
} from "@/lib/suppliers/cosmo-link";

import {
  PRODUCT_OFFER_ALLOWED_MEDIA_TYPES,
  PRODUCT_OFFER_MEDIA_MAX_BYTES,
  PRODUCT_OFFER_VALIDITY_MS,
} from "./constants";
import {
  isCatalogueProductEligible,
} from "./eligibility";
import { ProductOfferDomainError } from "./errors";
import { offerLineFacts } from "./line-match";
import {
  claimAcceptIdempotency,
  completeAcceptIdempotency,
  hashAcceptPayload,
} from "./idempotency";
import {
  acceptProductOfferSchema,
  rejectProductOfferSchema,
  submitProductOfferSchema,
  type SubmitProductOfferInput,
} from "./schema";

function decodeMedia(base64: string, contentType: string) {
  if (
    !(PRODUCT_OFFER_ALLOWED_MEDIA_TYPES as readonly string[]).includes(
      contentType,
    )
  ) {
    throw new ProductOfferDomainError(
      "VALIDATION",
      "Photo must be JPEG, PNG, or WebP.",
    );
  }
  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, "base64");
  } catch {
    throw new ProductOfferDomainError("VALIDATION", "Invalid photo data.");
  }
  if (!buffer.length || buffer.byteLength > PRODUCT_OFFER_MEDIA_MAX_BYTES) {
    throw new ProductOfferDomainError(
      "VALIDATION",
      "Photo must be under 500KB.",
    );
  }
  return new Uint8Array(buffer);
}

function lineDelivery(line: SubmitProductOfferInput["lines"][number]) {
  if (line.deliveryImmediate) {
    return { deliveryImmediate: true, availableDate: null as Date | null };
  }
  const availableDate = parseCalendarDateInput(line.availableDate!);
  if (!availableDate) {
    throw new ProductOfferDomainError(
      "VALIDATION",
      "Invalid delivery date.",
    );
  }
  return { deliveryImmediate: false, availableDate };
}

async function notifyCompanyOfSubmittedOffer(
  tx: Prisma.TransactionClient,
  args: {
    companyId: string;
    productOfferId: string;
    supplierName: string;
  },
) {
  const users = await tx.user.findMany({
    where: {
      companyId: args.companyId,
      isActive: true,
      OR: [
        { role: "ADMIN" },
        {
          role: "STAFF",
          staffRoles: {
            some: {
              role: {
                permissions: {
                  some: {
                    permission: {
                      code: {
                        in: ["SEND_SUPPLIER_REQUEST", "ALLOCATE_ORDER"],
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    },
    select: { id: true },
  });
  for (const user of users) {
    await createUserNotification({
      tx,
      userId: user.id,
      title: "New supplier offer",
      body: `${args.supplierName} sent a product offer for review.`,
      entityType: "ProductOffer",
      entityId: args.productOfferId,
    });
  }
}

async function notifySupplierUsers(
  tx: Prisma.TransactionClient,
  args: {
    companyId: string;
    supplierId: string;
    title: string;
    body: string;
    productOfferId: string;
  },
) {
  const users = await tx.user.findMany({
    where: {
      companyId: args.companyId,
      supplierId: args.supplierId,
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
      entityType: "ProductOffer",
      entityId: args.productOfferId,
    });
  }
}

/** Supplier creates and submits a product offer in one step (no separate draft save in MVP). */
export async function submitProductOffer(raw: unknown) {
  const user = await requireSupplier();
  if (!user.supplierId) {
    throw new ProductOfferDomainError("FORBIDDEN", "Supplier scope required.");
  }
  const parsed = submitProductOfferSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ProductOfferDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid offer.",
    );
  }
  const input = parsed.data;
  const supplierId = user.supplierId;
  const companyId = user.companyId;

  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.findFirst({
      where: { id: supplierId, companyId },
      select: { id: true, status: true, name: true },
    });
    if (!supplier || supplier.status !== "ACTIVE") {
      throw new ProductOfferDomainError("FORBIDDEN", "Supplier is not active.");
    }

    for (const line of input.lines) {
      if (line.kind === "catalogue") {
        const ok = await isCatalogueProductEligible(tx, {
          companyId,
          supplierId,
          productId: line.productId,
        });
        if (!ok) {
          throw new ProductOfferDomainError(
            "VALIDATION",
            "One or more products are not in your approved catalogue brands.",
          );
        }
      }
    }

    const now = new Date();
    const offerId = createId();
    await tx.productOffer.create({
      data: {
        id: offerId,
        companyId,
        supplierId,
        status: "SUBMITTED",
        validFrom: now,
        validUntil: new Date(now.getTime() + PRODUCT_OFFER_VALIDITY_MS),
        notes: input.notes?.trim() || null,
      },
    });

    for (const line of input.lines) {
      const delivery = lineDelivery(line);
      const itemId = createId();
      if (line.kind === "catalogue") {
        await tx.productOfferItem.create({
          data: {
            id: itemId,
            productOfferId: offerId,
            companyId,
            supplierId,
            productId: line.productId,
            quantityOffered: new Prisma.Decimal(line.quantity),
            unitPrice: new Prisma.Decimal(line.unitPrice),
            currencyCode: line.currencyCode,
            deliveryImmediate: delivery.deliveryImmediate,
            availableDate: delivery.availableDate,
          },
        });
      } else {
        const bytes = decodeMedia(line.media!.base64, line.media!.contentType);
        // Link to a company brand only when the typed name matches one exactly (case-insensitive).
        const matchedBrand = await tx.brand.findFirst({
          where: { companyId, name: { equals: line.proposedBrandName, mode: "insensitive" } },
          select: { id: true },
        });
        await tx.productOfferItem.create({
          data: {
            id: itemId,
            productOfferId: offerId,
            companyId,
            supplierId,
            productId: null,
            proposedName: line.proposedName,
            proposedBrandId: matchedBrand?.id ?? null,
            proposedBrandName: line.proposedBrandName,
            proposedBarcode: line.proposedBarcode,
            quantityOffered: new Prisma.Decimal(line.quantity),
            unitPrice: new Prisma.Decimal(line.unitPrice),
            currencyCode: line.currencyCode,
            deliveryImmediate: delivery.deliveryImmediate,
            availableDate: delivery.availableDate,
          },
        });
        await tx.productOfferMedia.create({
          data: {
            id: createId(),
            productOfferItemId: itemId,
            companyId,
            supplierId,
            contentType: line.media!.contentType,
            bytes,
            byteSize: bytes.byteLength,
          },
        });
      }
    }

    await writeAuditLog({
      tx,
      actorUserId: user.id,
      entityType: "ProductOffer",
      entityId: offerId,
      action: "SUBMIT",
      afterJson: { status: "SUBMITTED", lineCount: input.lines.length },
    });

    await notifyCompanyOfSubmittedOffer(tx, {
      companyId,
      productOfferId: offerId,
      supplierName: supplier.name,
    });

    return { productOfferId: offerId, status: "SUBMITTED" as const };
  });
}

export async function rejectProductOffer(raw: unknown) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const parsed = rejectProductOfferSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ProductOfferDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid reject.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const offer = await tx.productOffer.findFirst({
      where: { id: parsed.data.productOfferId, companyId: user.companyId },
      select: {
        id: true,
        status: true,
        supplierId: true,
        companyId: true,
      },
    });
    if (!offer) {
      throw new ProductOfferDomainError("NOT_FOUND", "Offer not found.");
    }
    if (offer.status !== "SUBMITTED") {
      throw new ProductOfferDomainError(
        "CONFLICT",
        "Only waiting offers can be rejected.",
      );
    }

    const reason = parsed.data.reason?.trim() || null;
    const updated = await tx.productOffer.updateMany({
      where: { id: offer.id, companyId: user.companyId, status: "SUBMITTED" },
      data: {
        status: "STAFF_NOT_INTERESTED",
        staffReviewedAt: new Date(),
        staffReviewedById: user.id,
        ...(reason ? { notes: reason } : {}),
      },
    });
    if (updated.count !== 1) {
      throw new ProductOfferDomainError(
        "CONFLICT",
        "Offer was already reviewed.",
        { retryable: true },
      );
    }

    await writeAuditLog({
      tx,
      actorUserId: user.id,
      entityType: "ProductOffer",
      entityId: offer.id,
      action: "REJECT",
      beforeJson: { status: "SUBMITTED" },
      afterJson: { status: "STAFF_NOT_INTERESTED" },
    });

    await notifySupplierUsers(tx, {
      companyId: offer.companyId,
      supplierId: offer.supplierId,
      title: "Offer rejected",
      body: "The company rejected your product offer.",
      productOfferId: offer.id,
    });

    return { productOfferId: offer.id, status: "STAFF_NOT_INTERESTED" as const };
  });
}

/**
 * Accept = the company agrees to buy. Every line must be a real company item the
 * supplier may sell; no PO is created here (see placeProductOfferOrder).
 */
export async function acceptProductOffer(raw: unknown) {
  const user = await requireStaffPermission("ALLOCATE_ORDER");
  const parsed = acceptProductOfferSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ProductOfferDomainError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid accept.");
  }
  const { productOfferId } = parsed.data;

  return prisma.$transaction(async (tx) => {
    const offer = await tx.productOffer.findFirst({
      where: { id: productOfferId, companyId: user.companyId },
      include: {
        items: { orderBy: { createdAt: "asc" } },
        supplier: { select: { id: true, name: true, status: true, supportsAllBrands: true } },
      },
    });
    if (!offer) throw new ProductOfferDomainError("NOT_FOUND", "Offer not found.");
    if (offer.status === "ACCEPTED") return { productOfferId: offer.id }; // already accepted
    if (offer.status !== "SUBMITTED") {
      throw new ProductOfferDomainError("CONFLICT", "Only waiting offers can be accepted.");
    }
    if (offer.supplier.status !== "ACTIVE") {
      throw new ProductOfferDomainError("CONFLICT", "Supplier is not active.");
    }
    if (!offer.items.length) throw new ProductOfferDomainError("VALIDATION", "Offer has no lines.");

    for (const item of offer.items) {
      const facts = await offerLineFacts(tx, {
        companyId: user.companyId,
        supplier: offer.supplier,
        item,
      });
      if (!facts.ready) {
        throw new ProductOfferDomainError(
          "VALIDATION",
          `"${item.proposedName ?? "An item"}" is not ready: link it to a company item and assign the brand and item to this supplier first.`,
        );
      }
    }

    const claimed = await tx.productOffer.updateMany({
      where: { id: offer.id, companyId: user.companyId, status: "SUBMITTED" },
      data: { status: "ACCEPTED", staffReviewedAt: new Date(), staffReviewedById: user.id },
    });
    if (claimed.count !== 1) {
      throw new ProductOfferDomainError("CONFLICT", "Offer was already reviewed.", { retryable: true });
    }
    await writeAuditLog({
      tx,
      actorUserId: user.id,
      entityType: "ProductOffer",
      entityId: offer.id,
      action: "ACCEPT",
      beforeJson: { status: "SUBMITTED" },
      afterJson: { status: "ACCEPTED" },
    });
    await notifySupplierUsers(tx, {
      companyId: user.companyId,
      supplierId: offer.supplierId,
      title: "Offer accepted",
      body: "The company accepted your offer. An order will follow.",
      productOfferId: offer.id,
    });
    return { productOfferId: offer.id };
  });
}

/** Second step: turn an ACCEPTED offer into a purchase order. */
export async function placeProductOfferOrder(raw: unknown) {
  const user = await requireStaffPermission("ALLOCATE_ORDER");
  const parsed = acceptProductOfferSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ProductOfferDomainError(
      "VALIDATION",
      parsed.error.issues[0]?.message ?? "Invalid accept.",
    );
  }
  const input = parsed.data;
  const requestHash = hashAcceptPayload(input);

  return prisma.$transaction(async (tx) => {
    const claim = await claimAcceptIdempotency(tx, {
      actorUserId: user.id,
      idempotencyKey: input.idempotencyKey,
      requestHash,
    });
    if (claim.kind === "replay") {
      return claim.result;
    }

    const offer = await tx.productOffer.findFirst({
      where: { id: input.productOfferId, companyId: user.companyId },
      include: {
        items: { orderBy: { createdAt: "asc" } },
        supplier: {
          select: { id: true, name: true, status: true, externalId: true },
        },
      },
    });
    if (!offer) {
      throw new ProductOfferDomainError("NOT_FOUND", "Offer not found.");
    }
    if (offer.status === "CONVERTED_TO_ORDER") {
      const existingPo = await tx.purchaseOrder.findFirst({
        where: {
          companyId: user.companyId,
          productOfferId: offer.id,
        },
        select: { id: true, orderNumber: true },
        orderBy: { createdAt: "desc" },
      });
      if (existingPo?.orderNumber) {
        const result = {
          purchaseOrderId: existingPo.id,
          orderNumber: existingPo.orderNumber,
          productOfferId: offer.id,
        };
        await completeAcceptIdempotency(tx, {
          actorUserId: user.id,
          idempotencyKey: input.idempotencyKey,
          requestHash,
          result,
        });
        return result;
      }
    }
    if (offer.status !== "ACCEPTED") {
      throw new ProductOfferDomainError(
        "CONFLICT",
        "Accept the offer before placing the order.",
      );
    }
    if (offer.supplier.status !== "ACTIVE") {
      throw new ProductOfferDomainError(
        "CONFLICT",
        "Supplier is not active.",
      );
    }
    if (!isSupplierLinkedToCosmo(offer.supplier)) {
      throw new ProductOfferDomainError(
        "CONFLICT",
        COSMO_LINK_REQUIRED_MESSAGE,
      );
    }
    if (!offer.items.length) {
      throw new ProductOfferDomainError(
        "VALIDATION",
        "Offer has no lines.",
      );
    }

    const claimed = await tx.productOffer.updateMany({
      where: {
        id: offer.id,
        companyId: user.companyId,
        status: "ACCEPTED",
      },
      data: { status: "CONVERTED_TO_ORDER" },
    });
    if (claimed.count !== 1) {
      throw new ProductOfferDomainError(
        "CONFLICT",
        "Offer was already reviewed.",
        { retryable: true },
      );
    }

    const earliestDate = offer.items
      .filter((item) => !item.deliveryImmediate && item.availableDate)
      .map((item) => item.availableDate!)
      .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

    const currencyCode =
      offer.items.find((item) => item.currencyCode)?.currencyCode ?? "LKR";

    const poId = createId();
    const po = await createPurchaseOrderWithUniqueNumber(tx, {
      id: poId,
      companyId: user.companyId,
      supplierId: offer.supplierId,
      status: "SENT",
      currencyCode,
      productOfferId: offer.id,
      originalExpectedDeliveryAt: earliestDate,
    });

    for (const item of offer.items) {
      if (
        item.quantityOffered == null ||
        item.unitPrice == null ||
        Number(item.quantityOffered.toString()) <= 0
      ) {
        throw new ProductOfferDomainError(
          "VALIDATION",
          "Offer lines need quantity and price.",
        );
      }

      // Accept already required every line to be a real company item.
      const productId = item.productId;
      if (!productId) {
        throw new ProductOfferDomainError(
          "VALIDATION",
          "Every line must be linked to a company item before placing the order.",
        );
      }

      await tx.orderItem.create({
        data: {
          id: createId(),
          purchaseOrderId: po.id,
          companyId: user.companyId,
          supplierId: offer.supplierId,
          productOfferItemId: item.id,
          productId,
          status: "ACTIVE",
          quantityOrdered: item.quantityOffered,
          unitPrice: item.unitPrice,
          originalExpectedDeliveryAt: item.deliveryImmediate
            ? null
            : item.availableDate,
        },
      });
    }

    await writeAuditLog({
      tx,
      actorUserId: user.id,
      entityType: "ProductOffer",
      entityId: offer.id,
      action: "PLACE_ORDER",
      beforeJson: { status: "ACCEPTED" },
      afterJson: {
        status: "CONVERTED_TO_ORDER",
        purchaseOrderId: po.id,
        orderNumber: po.orderNumber,
      },
    });
    await writeAuditLog({
      tx,
      actorUserId: user.id,
      entityType: "PurchaseOrder",
      entityId: po.id,
      action: "CREATE",
      afterJson: {
        status: "SENT",
        orderNumber: po.orderNumber,
        productOfferId: offer.id,
      },
    });

    await notifySupplierUsers(tx, {
      companyId: user.companyId,
      supplierId: offer.supplierId,
      title: "Order placed",
      body: `Order ${po.orderNumber} was placed from your offer. Confirm the order to schedule delivery.`,
      productOfferId: offer.id,
    });

    const result = {
      purchaseOrderId: po.id,
      orderNumber: po.orderNumber,
      productOfferId: offer.id,
    };
    await completeAcceptIdempotency(tx, {
      actorUserId: user.id,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      result,
    });
    return result;
  });
}
