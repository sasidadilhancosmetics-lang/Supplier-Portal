import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { createId } from "@/lib/id";
import { lockCompanyCatalogue } from "@/lib/osf-imports/catalogue-lock";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";

import { parseOsfXlsxBuffer, type ParsedOsfXlsxRow } from "./parse-osf-xlsx";

const PURPOSE = "OSF_WORKING_SET";
const CHUNK = 40;
const MANUAL_PHOTO_SOURCE = "manual-osf-xlsx";

/**
 * Persist Cosmo OSF "Image Src" onto ProductCatalogueMedia so the board can show photos.
 * Does not overwrite an existing APPROVED image from another source.
 */
async function upsertOsfImportPhoto(
  tx: Prisma.TransactionClient,
  args: {
    companyId: string;
    productId: string;
    sku: string;
    imageUrl: string | null;
    sourceUpdatedAt: Date;
  },
) {
  const safeUrl = catalogueImageUrl(args.imageUrl);
  if (!safeUrl) return;

  let storeHostname = "cdn.shopify.com";
  try {
    storeHostname = new URL(safeUrl).hostname;
  } catch {
    return;
  }

  const existing = await tx.productCatalogueMedia.findUnique({
    where: {
      companyId_productId: {
        companyId: args.companyId,
        productId: args.productId,
      },
    },
    select: { imageUrl: true, status: true, sourceLocationId: true },
  });

  if (
    existing?.status === "APPROVED" &&
    existing.imageUrl &&
    existing.sourceLocationId !== MANUAL_PHOTO_SOURCE
  ) {
    return;
  }

  // APPROVED CHECK requires Shopify identity fields; xlsx has no Cosmo ids.
  const synthetic = `osf-xlsx:${args.sku}`.slice(0, 64);
  await tx.productCatalogueMedia.upsert({
    where: {
      companyId_productId: {
        companyId: args.companyId,
        productId: args.productId,
      },
    },
    create: {
      companyId: args.companyId,
      productId: args.productId,
      sourceCompanyId: args.companyId,
      sourceLocationId: MANUAL_PHOTO_SOURCE,
      storeHostname,
      mappedSku: args.sku,
      imageUrl: safeUrl,
      cosmoProductItemId: synthetic,
      shopifyProductId: synthetic,
      shopifyVariantId: synthetic,
      status: "APPROVED",
      sourceUpdatedAt: args.sourceUpdatedAt,
      lastSuccessfulRefreshAt: new Date(),
    },
    update: {
      sourceCompanyId: args.companyId,
      sourceLocationId: MANUAL_PHOTO_SOURCE,
      storeHostname,
      mappedSku: args.sku,
      imageUrl: safeUrl,
      cosmoProductItemId: synthetic,
      shopifyProductId: synthetic,
      shopifyVariantId: synthetic,
      status: "APPROVED",
      sourceUpdatedAt: args.sourceUpdatedAt,
      lastSuccessfulRefreshAt: new Date(),
      refreshFailedAt: null,
    },
  });
}

async function provisionChunk(
  tx: Prisma.TransactionClient,
  companyId: string,
  rows: ParsedOsfXlsxRow[],
): Promise<Map<string, { brandId: string; productId: string }>> {
  const links = new Map<string, { brandId: string; productId: string }>();
  const brandNames = [...new Set(rows.map((row) => row.brandName))];
  const existingBrands = await tx.brand.findMany({
    where: { companyId, name: { in: brandNames } },
    select: { id: true, name: true },
  });
  const brandIdByName = new Map(existingBrands.map((brand) => [brand.name, brand.id]));
  for (const name of brandNames) {
    if (brandIdByName.has(name)) continue;
    const created = await tx.brand.create({
      data: { id: createId(), companyId, name },
      select: { id: true, name: true },
    });
    brandIdByName.set(created.name, created.id);
  }

  const skus = [...new Set(rows.map((row) => row.sku))];
  const existingProducts = await tx.product.findMany({
    where: { companyId, sku: { in: skus }, isActive: true },
    select: { id: true, brandId: true, sku: true, name: true },
  });
  const productByBrandSku = new Map(
    existingProducts
      .filter((product) => product.sku)
      .map((product) => [`${product.brandId}::${product.sku}`, product]),
  );

  for (const row of rows) {
    const brandId = brandIdByName.get(row.brandName);
    if (!brandId) continue;
    const key = `${brandId}::${row.sku}`;
    let product = productByBrandSku.get(key);
    if (!product) {
      // Prefer any active product with this SKU in the company (legacy single-SKU refs).
      const bySku = existingProducts.find((entry) => entry.sku === row.sku);
      if (bySku) {
        product = bySku;
      } else {
        product = await tx.product.create({
          data: {
            id: createId(),
            companyId,
            brandId,
            sku: row.sku,
            name: row.name,
            isActive: true,
          },
          select: { id: true, brandId: true, sku: true, name: true },
        });
        existingProducts.push(product);
        productByBrandSku.set(key, product);
      }
    } else if (product.name !== row.name) {
      await tx.product.update({
        where: { id: product.id },
        data: { name: row.name },
      });
    }
    if (row.barcode) {
      await tx.product.update({ where: { id: product.id }, data: { barcode: row.barcode } });
    }
    links.set(row.sku, { brandId: product.brandId, productId: product.id });
  }

  return links;
}

/**
 * Staff/Admin upload of Cosmo OSF .xlsx → OsfWorkingItem board rows + Brand/Product links.
 * Enables allocate/send purchasing without Cosmo Vercel Send.
 */
export async function importOsfXlsxToBoard(file: File) {
  const actor = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const name = file.name.toLowerCase();
  if (!name.endsWith(".xlsx")) {
    return { status: "INVALID" as const, error: "Upload a Cosmo OSF .xlsx file." };
  }
  if (file.size <= 0 || file.size > 40 * 1024 * 1024) {
    return { status: "INVALID" as const, error: "OSF file must be between 1 byte and 40 MB." };
  }

  let parsed;
  try {
    parsed = await parseOsfXlsxBuffer(Buffer.from(await file.arrayBuffer()));
  } catch (error) {
    return {
      status: "INVALID" as const,
      error: error instanceof Error ? error.message : "Unable to read OSF workbook.",
    };
  }

  if (!parsed.rows.length) {
    return {
      status: "EMPTY" as const,
      error: "No rows with TOTAL ORDER QTY greater than zero were found.",
      skippedNonPositiveQty: parsed.skippedNonPositiveQty,
    };
  }

  const sourceUpdatedAt = parsed.asOfDate
    ? new Date(`${parsed.asOfDate}T00:00:00.000Z`)
    : new Date();
  if (Number.isNaN(sourceUpdatedAt.getTime())) {
    return { status: "INVALID" as const, error: "Info.asOfDate is not a valid date." };
  }

  const companyId = actor.companyId;
  let updated = 0;

  const locked = await prisma.$transaction(async (tx) => {
    return lockCompanyCatalogue(tx, companyId, "receive-import");
  });
  if (!locked) {
    return { status: "UNAVAILABLE" as const, error: "Company catalogue is busy. Try again." };
  }

  try {
    for (let i = 0; i < parsed.rows.length; i += CHUNK) {
      const chunk = parsed.rows.slice(i, i + CHUNK);
      await prisma.$transaction(async (tx) => {
        const links = await provisionChunk(tx, companyId, chunk);
        for (const row of chunk) {
          const link = links.get(row.sku);
          await tx.osfWorkingItem.upsert({
            where: { companyId_sku: { companyId, sku: row.sku } },
            create: {
              companyId,
              sku: row.sku,
              name: row.name,
              brandName: row.brandName,
              brandId: link?.brandId ?? null,
              productId: link?.productId ?? null,
              erp1Priority: row.erp1Priority,
              erp2Priority: row.erp2Priority,
              rop: row.rop,
              reorderQty: row.reorderQty,
              stockOnHand: row.stockOnHand,
              sourceUpdatedAt,
            },
            update: {
              name: row.name,
              brandName: row.brandName,
              brandId: link?.brandId ?? null,
              productId: link?.productId ?? null,
              erp1Priority: row.erp1Priority,
              erp2Priority: row.erp2Priority,
              rop: row.rop,
              reorderQty: row.reorderQty,
              stockOnHand: row.stockOnHand,
              sourceUpdatedAt,
            },
          });
          if (link?.productId) {
            await upsertOsfImportPhoto(tx, {
              companyId,
              productId: link.productId,
              sku: row.sku,
              imageUrl: row.imageUrl,
              sourceUpdatedAt,
            });
          }
          updated++;
        }
      }, { timeout: 30_000 });
    }

    await prisma.cosmoSyncState.upsert({
      where: { companyId_purpose: { companyId, purpose: PURPOSE } },
      create: {
        companyId,
        purpose: PURPOSE,
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastItemCount: updated,
        lastErrorCode: null,
        checkpoint: {
          source: "manual-osf-xlsx",
          fileName: file.name.slice(0, 200),
          asOfDate: parsed.asOfDate,
          skippedNonPositiveQty: parsed.skippedNonPositiveQty,
        },
      },
      update: {
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastItemCount: updated,
        lastErrorCode: null,
        checkpoint: {
          source: "manual-osf-xlsx",
          fileName: file.name.slice(0, 200),
          asOfDate: parsed.asOfDate,
          skippedNonPositiveQty: parsed.skippedNonPositiveQty,
        },
      },
    });
  } catch (error) {
    await prisma.cosmoSyncState.upsert({
      where: { companyId_purpose: { companyId, purpose: PURPOSE } },
      create: {
        companyId,
        purpose: PURPOSE,
        lastAttemptAt: new Date(),
        lastErrorCode: "MANUAL_XLSX_IMPORT_FAILED",
      },
      update: {
        lastAttemptAt: new Date(),
        lastErrorCode: "MANUAL_XLSX_IMPORT_FAILED",
      },
    }).catch(() => undefined);
    return {
      status: "FAILED" as const,
      error: error instanceof Error ? error.message : "OSF import failed.",
    };
  }

  return {
    status: "OK" as const,
    updated,
    skippedNonPositiveQty: parsed.skippedNonPositiveQty,
    asOfDate: parsed.asOfDate,
  };
}
