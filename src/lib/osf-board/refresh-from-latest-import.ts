import "server-only";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { refreshOsfBoardBestEffort } from "@/lib/integrations/cosmo/ingest";
import {
  parseCosmoOsfPushPayload,
  type CosmoOsfItem,
} from "@/lib/integrations/cosmo/schema";

const CHUNK_WINDOW_MS = 15 * 60 * 1000;

/**
 * Rebuild `/staff/osf` from the latest Cosmo Send import(s) already stored in Portal.
 * Does not call ERP or Cosmo — for live ERP stock/priority, Cosmo must Send again.
 * Chunked Sends are merged by SKU (newest import wins) within a 15-minute window.
 */
export async function refreshOsfBoardFromLatestImport() {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const { companyId } = user;

  const latest = await prisma.osfImport.findFirst({
    where: {
      companyId,
      contractVersion: "cosmo-osf-push.v1",
      status: { not: "FAILED" },
    },
    orderBy: [{ receivedAt: "desc" }],
    select: { id: true, receivedAt: true, payload: true },
  });
  if (!latest) {
    return {
      ok: false as const,
      error:
        "No Cosmo OSF Send found yet. Use Cosmo → Send to Supplier Portal, or upload an OSF .xlsx.",
    };
  }

  const windowStart = new Date(latest.receivedAt.getTime() - CHUNK_WINDOW_MS);
  const imports = await prisma.osfImport.findMany({
    where: {
      companyId,
      contractVersion: "cosmo-osf-push.v1",
      status: { not: "FAILED" },
      receivedAt: { gte: windowStart, lte: latest.receivedAt },
    },
    orderBy: [{ receivedAt: "asc" }],
    select: { id: true, receivedAt: true, payload: true },
  });

  const bySku = new Map<string, CosmoOsfItem>();
  for (const row of imports) {
    let parsed;
    try {
      parsed = parseCosmoOsfPushPayload(row.payload);
    } catch {
      continue;
    }
    for (const item of parsed.items) {
      bySku.set(item.sku, item);
    }
  }

  const items = [...bySku.values()];
  if (items.length === 0) {
    return {
      ok: false as const,
      error: "Latest Cosmo Send payload could not be read. Re-Send from Cosmo.",
    };
  }

  await refreshOsfBoardBestEffort({
    companyId,
    items,
    sourceUpdatedAt: latest.receivedAt,
  });

  const count = await prisma.osfWorkingItem.count({ where: { companyId } });
  return {
    ok: true as const,
    itemCount: items.length,
    boardCount: count,
    receivedAt: latest.receivedAt.toISOString(),
    importCount: imports.length,
  };
}
