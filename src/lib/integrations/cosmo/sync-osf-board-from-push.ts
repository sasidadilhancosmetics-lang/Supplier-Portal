import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import { createId } from "@/lib/id";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";

import type { MappedLine } from "./mapping";
import type { CosmoOsfItem } from "./schema";

const PURPOSE = "OSF_WORKING_SET";
const UPDATE_CHUNK = 40;
const PUSH_PHOTO_SOURCE = "cosmo-osf-push";

function decimalText(value: number | string | null | undefined): string | null {
  if (value == null) return null;
  return String(value);
}

function chunk<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/**
 * Refresh the Staff OSF board from an existing Cosmo OSF push (cosmo-osf-push.v1).
 * Batches reads/writes so a full Main OSF (~600+ lines) does not N+1 timeout.
 */
export async function syncOsfBoardFromOsfPush(
  tx: Prisma.TransactionClient,
  args: {
    companyId: string;
    items: CosmoOsfItem[];
    mapped: MappedLine[];
    sourceUpdatedAt: Date;
  },
): Promise<number> {
  const { companyId, items, mapped, sourceUpdatedAt } = args;
  if (items.length === 0) {
    await tx.cosmoSyncState.upsert({
      where: { companyId_purpose: { companyId, purpose: PURPOSE } },
      create: {
        companyId,
        purpose: PURPOSE,
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastItemCount: 0,
      },
      update: {
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastItemCount: 0,
        lastErrorCode: null,
      },
    });
    return 0;
  }

  const skus = items.map((item) => item.sku);
  const existing = await tx.osfWorkingItem.findMany({
    where: { companyId, sku: { in: skus } },
    select: { id: true, sku: true, sourceUpdatedAt: true },
  });
  const bySku = new Map(existing.map((row) => [row.sku, row]));

  const toCreate: Prisma.OsfWorkingItemCreateManyInput[] = [];
  const toUpdate: Array<{
    id: string;
    name: string;
    brandName: string;
    brandId: string | null;
    productId: string | null;
    erp1Priority: string | null;
    erp2Priority: string | null;
    rop: string | null;
    reorderQty: string;
    stockOnHand: string | null;
  }> = [];

  for (let index = 0; index < items.length; index++) {
    const item = items[index]!;
    const line = mapped[index];
    const stock = decimalText(item.snapshot?.totalStock);
    const rop = decimalText(item.snapshot?.totalRop);
    const reorderQty = String(item.quantity.totalOrderQty);
    const name = item.description.trim() || item.sku;
    const brandName = item.brand.name;
    const brandId = line?.brandId ?? null;
    const productId = line?.productId ?? null;
    const erp1Priority = item.priorities?.erp1 ?? null;
    const erp2Priority = item.priorities?.erp2 ?? null;
    const current = bySku.get(item.sku);
    if (current && current.sourceUpdatedAt >= sourceUpdatedAt) continue;

    if (!current) {
      toCreate.push({
        id: createId(),
        companyId,
        sku: item.sku,
        name,
        brandName,
        brandId,
        productId,
        erp1Priority,
        erp2Priority,
        rop,
        reorderQty,
        stockOnHand: stock,
        sourceUpdatedAt,
      });
      continue;
    }

    toUpdate.push({
      id: current.id,
      name,
      brandName,
      brandId,
      productId,
      erp1Priority,
      erp2Priority,
      rop,
      reorderQty,
      stockOnHand: stock,
    });
  }

  if (toCreate.length > 0) {
    for (const batch of chunk(toCreate, 200)) {
      // Concurrent chunked Cosmo Sends can race; never fail the board on duplicates.
      await tx.osfWorkingItem.createMany({ data: batch, skipDuplicates: true });
    }
  }

  for (const batch of chunk(toUpdate, UPDATE_CHUNK)) {
    await Promise.all(
      batch.map((row) =>
        tx.osfWorkingItem.update({
          where: { id: row.id },
          data: {
            name: row.name,
            brandName: row.brandName,
            brandId: row.brandId,
            productId: row.productId,
            erp1Priority: row.erp1Priority,
            erp2Priority: row.erp2Priority,
            rop: row.rop,
            reorderQty: row.reorderQty,
            stockOnHand: row.stockOnHand,
            sourceUpdatedAt,
          },
        }),
      ),
    );
  }

  // Photos are enrichment only — never fail OSF board upserts on media errors.
  // APPROVED rows require cosmoProductItemId + shopifyProductId + shopifyVariantId
  // (DB CHECK). Prefer Cosmo Shopify ids; fall back to stable synthetic keys.
  const photos: Array<{
    productId: string;
    sku: string;
    imageUrl: string;
    cosmoProductItemId: string;
    shopifyProductId: string;
    shopifyVariantId: string;
  }> = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index]!;
    const productId = mapped[index]?.productId;
    const safeUrl = catalogueImageUrl(item.imageUrl ?? null);
    if (!productId || !safeUrl) continue;
    const synthetic = `osf-push:${item.sku}`.slice(0, 64);
    photos.push({
      productId,
      sku: item.sku,
      imageUrl: safeUrl,
      cosmoProductItemId: (item.cosmoProductItemId ?? synthetic).slice(0, 200),
      shopifyProductId: (item.shopifyProductId ?? synthetic).slice(0, 64),
      shopifyVariantId: (item.shopifyVariantId ?? synthetic).slice(0, 64),
    });
  }
  for (const batch of chunk(photos, UPDATE_CHUNK)) {
    const results = await Promise.allSettled(
      batch.map(async (photo) => {
        let storeHostname = "cdn.shopify.com";
        try {
          storeHostname = new URL(photo.imageUrl).hostname;
        } catch {
          return;
        }
        await tx.productCatalogueMedia.upsert({
          where: {
            companyId_productId: { companyId, productId: photo.productId },
          },
          create: {
            companyId,
            productId: photo.productId,
            sourceCompanyId: companyId,
            sourceLocationId: PUSH_PHOTO_SOURCE,
            storeHostname,
            mappedSku: photo.sku,
            imageUrl: photo.imageUrl,
            cosmoProductItemId: photo.cosmoProductItemId,
            shopifyProductId: photo.shopifyProductId,
            shopifyVariantId: photo.shopifyVariantId,
            status: "APPROVED",
            sourceUpdatedAt,
            lastSuccessfulRefreshAt: new Date(),
          },
          update: {
            sourceLocationId: PUSH_PHOTO_SOURCE,
            storeHostname,
            mappedSku: photo.sku,
            imageUrl: photo.imageUrl,
            cosmoProductItemId: photo.cosmoProductItemId,
            shopifyProductId: photo.shopifyProductId,
            shopifyVariantId: photo.shopifyVariantId,
            status: "APPROVED",
            sourceUpdatedAt,
            lastSuccessfulRefreshAt: new Date(),
            refreshFailedAt: null,
          },
        });
      }),
    );
    const photoFailures = results.filter((row) => row.status === "rejected").length;
    if (photoFailures > 0) {
      console.error("osf_board_photo_upsert_partial_failure", {
        event: "osf_board_photo_upsert_partial_failure",
        companyId,
        photoFailures,
        batchSize: batch.length,
      });
    }
  }

  const boardCount = await tx.osfWorkingItem.count({ where: { companyId } });
  await tx.cosmoSyncState.upsert({
    where: { companyId_purpose: { companyId, purpose: PURPOSE } },
    create: {
      companyId,
      purpose: PURPOSE,
      lastSuccessAt: new Date(),
      lastAttemptAt: new Date(),
      lastItemCount: boardCount,
    },
    update: {
      lastSuccessAt: new Date(),
      lastAttemptAt: new Date(),
      lastItemCount: boardCount,
      lastErrorCode: null,
    },
  });

  return boardCount;
}
