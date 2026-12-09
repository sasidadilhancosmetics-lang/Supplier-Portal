import "server-only";

import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { lockCompanyCatalogue } from "@/lib/osf-imports/catalogue-lock";

import { assertCosmoCompanyBinding, authenticateIntegrationCredential, touchCredentialLastUsed } from "./credentials";
import { CosmoIngestError } from "./errors";
import { OSF_WORKING_SET_VERSION, osfWorkingSetSchema } from "./osf-working-set-schema";

const PURPOSE = "OSF_WORKING_SET";

export async function ingestOsfWorkingSet(
  authorizationHeader: string | null,
  version: string | null,
  body: unknown,
) {
  const credential = await authenticateIntegrationCredential({
    authorizationHeader,
    purpose: PURPOSE,
  });
  const parsed = osfWorkingSetSchema.safeParse(body);
  if (version !== OSF_WORKING_SET_VERSION || !parsed.success) {
    throw new CosmoIngestError("VALIDATION", "Invalid OSF working-set snapshot.");
  }
  const { cosmoCompanyId, items, observedAt } = parsed.data;
  assertCosmoCompanyBinding(credential, cosmoCompanyId);
  const { companyId } = credential;
  const snapshotAt = new Date(observedAt);
  if (snapshotAt.getTime() > Date.now() + 60_000) {
    throw new CosmoIngestError("VALIDATION", "The OSF snapshot is dated in the future.");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.cosmoSyncState.upsert({
        where: { companyId_purpose: { companyId, purpose: PURPOSE } },
        create: { companyId, purpose: PURPOSE, lastAttemptAt: new Date() },
        update: { lastAttemptAt: new Date(), lastErrorCode: null },
      });
      if (!await lockCompanyCatalogue(tx, companyId, "receive-import")) {
        throw new CosmoIngestError("COMPANY_MISMATCH", "The company is unavailable.");
      }

      let updated = 0;
      for (const item of items) {
        const brands = await tx.brand.findMany({
          where: { companyId, name: { equals: item.brand, mode: "insensitive" } },
          select: { id: true },
          take: 2,
        });
        if (brands.length > 1) {
          throw new CosmoIngestError("IDEMPOTENCY_CONFLICT", "Ambiguous brand mapping needs review.");
        }
        const brand = brands[0] ?? await tx.brand.create({
          data: { companyId, name: item.brand },
          select: { id: true },
        });

        let product = await tx.product.findFirst({
          where: { companyId, sku: item.sku },
          select: { id: true, brandId: true, isActive: true },
        });
        if (product && (product.brandId !== brand.id || !product.isActive)) {
          throw new CosmoIngestError("IDEMPOTENCY_CONFLICT", "An existing product mapping needs review.");
        }
        if (!product) {
          const catalogue = await tx.companyCatalogueItem.findUnique({
            where: { companyId_sku: { companyId, sku: item.sku } },
            select: { productId: true },
          });
          if (catalogue) {
            product = await tx.product.findFirst({
              where: { id: catalogue.productId, companyId },
              select: { id: true, brandId: true, isActive: true },
            });
          }
        }
        if (!product) {
          product = await tx.product.create({
            data: {
              companyId,
              brandId: brand.id,
              sku: item.sku,
              name: item.name,
            },
            select: { id: true, brandId: true, isActive: true },
          });
        }

        // Before the stale-snapshot skip so a re-push can backfill a missing barcode.
        if (item.barcode && !/^no barcode$/i.test(item.barcode)) {
          await tx.product.update({ where: { id: product.id }, data: { barcode: item.barcode } });
        }

        const current = await tx.osfWorkingItem.findUnique({
          where: { companyId_sku: { companyId, sku: item.sku } },
          select: { sourceUpdatedAt: true },
        });
        if (current && current.sourceUpdatedAt >= snapshotAt) continue;

        await tx.osfWorkingItem.upsert({
          where: { companyId_sku: { companyId, sku: item.sku } },
          create: {
            companyId,
            sku: item.sku,
            cosmoProductItemId: item.cosmoProductItemId ?? null,
            name: item.name,
            brandName: item.brand,
            brandId: brand.id,
            productId: product.id,
            erp1Priority: item.erp1Priority ?? null,
            erp2Priority: item.erp2Priority ?? null,
            rop: item.rop ?? null,
            reorderQty: item.reorderQty,
            stockOnHand: item.stockOnHand ?? null,
            sourceUpdatedAt: snapshotAt,
          },
          update: {
            cosmoProductItemId: item.cosmoProductItemId ?? null,
            name: item.name,
            brandName: item.brand,
            brandId: brand.id,
            productId: product.id,
            erp1Priority: item.erp1Priority ?? null,
            erp2Priority: item.erp2Priority ?? null,
            rop: item.rop ?? null,
            reorderQty: item.reorderQty,
            stockOnHand: item.stockOnHand ?? null,
            sourceUpdatedAt: snapshotAt,
          },
        });
        updated++;
      }

      await tx.cosmoSyncState.upsert({
        where: { companyId_purpose: { companyId, purpose: PURPOSE } },
        create: {
          companyId,
          purpose: PURPOSE,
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
      await writeAuditLog({
        tx,
        actorUserId: null,
        entityType: "IntegrationCredential",
        entityId: credential.id,
        action: "OSF_WORKING_SET_IMPORTED",
        afterJson: { companyId, updated, observedAt },
      });
      return { updated };
    }, { timeout: 20_000 });
  } catch (error) {
    if (!(error instanceof CosmoIngestError)) {
      await prisma.cosmoSyncState.upsert({
        where: { companyId_purpose: { companyId, purpose: PURPOSE } },
        create: {
          companyId,
          purpose: PURPOSE,
          lastAttemptAt: new Date(),
          lastErrorCode: "UNEXPECTED",
        },
        update: { lastAttemptAt: new Date(), lastErrorCode: "UNEXPECTED" },
      }).catch(() => undefined);
    }
    throw error;
  }
}
