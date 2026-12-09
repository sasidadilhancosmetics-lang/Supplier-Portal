import "server-only";

import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { lockCompanyCatalogue } from "@/lib/osf-imports/catalogue-lock";

import { COMPANY_CATALOGUE_VERSION, companyCatalogueSchema } from "./catalogue-schema";
import { assertCosmoCompanyBinding, authenticateIntegrationCredential, touchCredentialLastUsed } from "./credentials";
import { CosmoIngestError } from "./errors";

export async function ingestCompanyCatalogue(authorizationHeader: string | null, version: string | null, body: unknown) {
  const credential = await authenticateIntegrationCredential({ authorizationHeader, purpose: "COMPANY_CATALOGUE" });
  const parsed = companyCatalogueSchema.safeParse(body);
  if (version !== COMPANY_CATALOGUE_VERSION || !parsed.success) {
    throw new CosmoIngestError("VALIDATION", "Invalid company catalogue snapshot.");
  }
  const { cosmoCompanyId, items, observedAt } = parsed.data;
  assertCosmoCompanyBinding(credential, cosmoCompanyId);
  const { companyId } = credential;
  const snapshotAt = new Date(observedAt);
  if (snapshotAt.getTime() > Date.now() + 60_000) {
    throw new CosmoIngestError("VALIDATION", "The catalogue snapshot is dated in the future.");
  }

  return prisma.$transaction(async (tx) => {
    if (!await lockCompanyCatalogue(tx, companyId, "receive-import")) {
      throw new CosmoIngestError("COMPANY_MISMATCH", "The catalogue company is unavailable.");
    }
    let updated = 0;
    for (const item of items) {
      const { sku, cosmoProductItemId } = item;
      const current = await tx.companyCatalogueItem.findUnique({
        where: { companyId_sku: { companyId, sku } },
        include: { product: { select: { sku: true, brand: { select: { name: true } } } } },
      });
      if (current && (current.cosmoCompanyId !== cosmoCompanyId ||
          current.cosmoProductItemId !== cosmoProductItemId || current.product.sku !== sku ||
          current.product.brand.name.toLowerCase() !== item.brand.toLowerCase())) {
        throw new CosmoIngestError("IDEMPOTENCY_CONFLICT", "An existing product mapping needs review.");
      }
      if (current && current.sourceUpdatedAt >= snapshotAt) continue;

      let productId = current?.productId;
      if (!productId) {
        const [brands, products] = await Promise.all([
          tx.brand.findMany({ where: { companyId, name: { equals: item.brand, mode: "insensitive" } }, select: { id: true }, take: 2 }),
          tx.product.findMany({ where: { companyId, sku }, select: { id: true, brandId: true, isActive: true }, take: 2 }),
        ]);
        if (brands.length > 1 || products.length > 1 ||
          (products[0] && (products[0].brandId !== brands[0]?.id || !products[0].isActive))) {
          throw new CosmoIngestError("IDEMPOTENCY_CONFLICT", "An existing product mapping needs review.");
        }
        const brand = brands[0] ?? await tx.brand.create({ data: { companyId, name: item.brand }, select: { id: true } });
        const product = products[0] ?? await tx.product.create({
          data: { companyId, brandId: brand.id, sku, name: item.name },
          select: { id: true },
        });
        productId = product.id;
      }
      if (item.barcode && !/^no barcode$/i.test(item.barcode)) await tx.product.update({ where: { id: productId }, data: { barcode: item.barcode } });
      const key = { companyId, productId };
      const stockOnHand = item.stock?.onHand ?? null;
      const stockObservedAt = item.stock
        ? new Date(item.stock.observedAt ?? observedAt)
        : null;
      const data = {
        sourceUpdatedAt: snapshotAt,
        companyPrices: item.prices,
        stockOnHand,
        stockObservedAt,
      };
      await tx.companyCatalogueItem.upsert({
        where: { productId_companyId: key },
        create: { ...key, ...data, sku, cosmoCompanyId, cosmoProductItemId },
        update: data,
      });
      if (item.photo) {
        const media = {
          sourceCompanyId: cosmoCompanyId,
          sourceLocationId: item.photo.locationId,
          storeHostname: item.photo.storeHostname,
          cosmoProductItemId,
          shopifyProductId: item.photo.shopifyProductId,
          shopifyVariantId: item.photo.shopifyVariantId,
          imageUrl: item.photo.imageUrl,
          mappedSku: sku,
          sourceUpdatedAt: snapshotAt,
          status: "APPROVED" as const,
        };
        // Existing photo reviews and source bindings are owned by the Media workflow.
        await tx.productCatalogueMedia.createMany({ data: [{ ...key, ...media }], skipDuplicates: true });
      }
      await writeAuditLog({
        tx, actorUserId: null, entityType: "Product", entityId: productId,
        action: "COMPANY_CATALOGUE_IMPORTED",
        afterJson: { integrationCredentialId: credential.id, sku, observedAt },
      });
      updated++;
    }
    await tx.cosmoSyncState.upsert({
      where: { companyId_purpose: { companyId, purpose: "COMPANY_CATALOGUE" } },
      create: {
        companyId,
        purpose: "COMPANY_CATALOGUE",
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastItemCount: updated,
      },
      update: {
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastItemCount: updated,
        lastErrorCode: null,
      },
    });
    await touchCredentialLastUsed({ credentialId: credential.id, tx });
    return { updated };
  }, { timeout: 20_000 });
}
