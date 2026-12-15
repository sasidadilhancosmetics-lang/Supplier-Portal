import "server-only";

import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { remapOsfRequestSuggestionsForCosmoIds } from "@/lib/osf-imports/suggestion-remap";
import { lockSuppliers } from "@/lib/suppliers/locking";

import { ProductOfferDomainError } from "./errors";
import { offerLineFacts } from "./line-match";

const assignSchema = z.object({
  productOfferId: z.string().min(1).max(128),
  itemId: z.string().min(1).max(128),
  action: z.enum(["BRAND", "ITEM"]),
});

/**
 * From an offer line: give the supplier the line's brand, or the matched item
 * (restore it if hidden and link the line to it). Never creates brands or products.
 */
export async function assignOfferLine(raw: unknown) {
  const actor = await requireStaffPermission("MANAGE_SUPPLIERS");
  const parsed = assignSchema.safeParse(raw);
  if (!parsed.success) throw new ProductOfferDomainError("VALIDATION", "Invalid request.");
  const { productOfferId, itemId, action } = parsed.data;
  const { companyId } = actor;

  const offer = await prisma.productOffer.findFirst({
    where: { id: productOfferId, companyId },
    select: { supplierId: true, status: true },
  });
  if (!offer) throw new ProductOfferDomainError("NOT_FOUND", "Offer not found.");
  if (offer.status !== "SUBMITTED") {
    throw new ProductOfferDomainError("CONFLICT", "Only waiting offers can be changed.");
  }

  return prisma.$transaction(async (tx) => {
    if (!(await lockSuppliers(tx, companyId, [offer.supplierId])).length) {
      throw new ProductOfferDomainError("NOT_FOUND", "Supplier not found.");
    }
    const [supplier, item] = await Promise.all([
      tx.supplier.findFirst({
        where: { id: offer.supplierId, companyId },
        select: { id: true, supportsAllBrands: true, externalId: true },
      }),
      tx.productOfferItem.findFirst({
        where: { id: itemId, productOfferId, companyId },
        select: {
          id: true,
          productId: true,
          proposedBrandId: true,
          proposedBrandName: true,
          proposedName: true,
          proposedBarcode: true,
        },
      }),
    ]);
    if (!supplier || !item) throw new ProductOfferDomainError("NOT_FOUND", "Offer line not found.");

    const facts = await offerLineFacts(tx, { companyId, supplier, item });

    if (action === "BRAND") {
      if (!facts.brand) {
        throw new ProductOfferDomainError(
          "VALIDATION",
          "This brand is not in our system yet. Add it in Cosmo OS and sync it to the portal first.",
        );
      }
      if (!facts.brandAssigned) {
        await tx.supplierBrand.createMany({
          data: [{ supplierId: supplier.id, brandId: facts.brand.id }],
          skipDuplicates: true,
        });
        if (supplier.externalId) {
          await remapOsfRequestSuggestionsForCosmoIds(tx, { companyId, cosmoSupplierIds: [supplier.externalId] });
        }
        await writeAuditLog({
          tx,
          actorUserId: actor.id,
          entityType: "Supplier",
          entityId: supplier.id,
          action: "BRAND_ASSIGNED_FROM_OFFER",
          afterJson: { productOfferId, brandId: facts.brand.id },
        });
      }
      return { ok: true as const };
    }

    if (!facts.product) {
      throw new ProductOfferDomainError(
        "VALIDATION",
        "No item in our catalogue matches this barcode or name. Add it in Cosmo OS and sync it to the portal first.",
      );
    }
    if (!facts.brandAssigned) {
      throw new ProductOfferDomainError("VALIDATION", "Assign the brand to this supplier first.");
    }
    if (facts.productHidden) {
      await tx.supplierCatalogueSkuExclusion.deleteMany({
        where: { companyId, supplierId: supplier.id, productId: facts.product.id },
      });
    }
    if (!item.productId) {
      await tx.productOfferItem.update({ where: { id: item.id }, data: { productId: facts.product.id } });
    }
    await writeAuditLog({
      tx,
      actorUserId: actor.id,
      entityType: "ProductOffer",
      entityId: productOfferId,
      action: "ITEM_ASSIGNED_FROM_OFFER",
      afterJson: { itemId, productId: facts.product.id, restored: facts.productHidden },
    });
    return { ok: true as const };
  });
}
