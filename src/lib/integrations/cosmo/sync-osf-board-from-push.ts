import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import type { MappedLine } from "./mapping";
import type { CosmoOsfItem } from "./schema";

const PURPOSE = "OSF_WORKING_SET";

function decimalText(value: number | string | null | undefined): string | null {
  if (value == null) return null;
  return String(value);
}

/**
 * Refresh the Staff OSF board from an existing Cosmo OSF push (cosmo-osf-push.v1).
 * Uses the same SUPPLIER_PORTAL_INTEGRATION_TOKEN / OSF_REQUIREMENTS ingest path —
 * no separate Cosmo credential or Vercel env change.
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
  let updated = 0;

  for (let index = 0; index < items.length; index++) {
    const item = items[index]!;
    const line = mapped[index];
    const stock = decimalText(item.snapshot?.totalStock);
    const rop = decimalText(item.snapshot?.totalRop);
    const reorderQty = String(item.quantity.totalOrderQty);

    const current = await tx.osfWorkingItem.findUnique({
      where: { companyId_sku: { companyId, sku: item.sku } },
      select: { sourceUpdatedAt: true },
    });
    if (current && current.sourceUpdatedAt >= sourceUpdatedAt) continue;

    await tx.osfWorkingItem.upsert({
      where: { companyId_sku: { companyId, sku: item.sku } },
      create: {
        companyId,
        sku: item.sku,
        name: item.description.trim() || item.sku,
        brandName: item.brand.name,
        brandId: line?.brandId ?? null,
        productId: line?.productId ?? null,
        erp1Priority: item.priorities?.erp1 ?? null,
        erp2Priority: item.priorities?.erp2 ?? null,
        rop,
        reorderQty,
        stockOnHand: stock,
        sourceUpdatedAt,
      },
      update: {
        name: item.description.trim() || item.sku,
        brandName: item.brand.name,
        brandId: line?.brandId ?? null,
        productId: line?.productId ?? null,
        erp1Priority: item.priorities?.erp1 ?? null,
        erp2Priority: item.priorities?.erp2 ?? null,
        rop,
        reorderQty,
        stockOnHand: stock,
        sourceUpdatedAt,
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

  return updated;
}
