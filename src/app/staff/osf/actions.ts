"use server";

import { revalidatePath } from "next/cache";

import { requireStaffPermission } from "@/lib/auth/guards";
import { requestCosmoOsfRefresh } from "@/lib/integrations/cosmo/osf-refresh";
import {
  listOsfBoardBucketDisplay,
  listRecentSuppliersForSku,
} from "@/lib/osf-board/queries";
import { refreshOsfBoardFromLatestImport } from "@/lib/osf-board/refresh-from-latest-import";
import { sendOsfBoardRequests } from "@/lib/osf-board/send-requests";
import { RequestDomainError } from "@/lib/requests/errors";

export type RecentSupplierRow = Awaited<ReturnType<typeof listRecentSuppliersForSku>>[number];
export type OsfBoardBucketDisplayRow = Awaited<
  ReturnType<typeof listOsfBoardBucketDisplay>
>[number];

export async function syncOsfBoardAction(): Promise<{
  ok: boolean;
  error?: string;
  itemCount?: number;
  boardCount?: number;
  message?: string;
  /** Cosmo is computing live figures; they arrive over the next few minutes. */
  started?: boolean;
}> {
  try {
    const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
    const refresh = await requestCosmoOsfRefresh(user.companyId);
    if (refresh === "STARTED") return { ok: true, started: true };
    if (refresh !== "UNCONFIGURED") {
      return { ok: false, error: `Sync did not start: ${refresh.failed}.` };
    }
    // Live sync not set up yet: rebuild from what Cosmo last sent.
    const result = await refreshOsfBoardFromLatestImport();
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    revalidatePath("/staff/osf");
    return {
      ok: true,
      itemCount: result.itemCount,
      boardCount: result.boardCount,
      message: `Board refreshed from last Cosmo Send (${result.itemCount} SKUs across ${result.importCount} chunk${result.importCount === 1 ? "" : "s"}). For live ERP stock/priority, Send again from Cosmo.`,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unable to sync OSF board.",
    };
  }
}

export async function loadRecentSuppliersAction(sku: string): Promise<{
  ok: boolean;
  suppliers?: RecentSupplierRow[];
  error?: string;
}> {
  try {
    const suppliers = await listRecentSuppliersForSku(sku);
    return { ok: true, suppliers };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unable to load suppliers.",
    };
  }
}

export async function loadOsfBoardBucketDetailsAction(workingItemIds: string[]): Promise<{
  ok: boolean;
  items?: OsfBoardBucketDisplayRow[];
  error?: string;
}> {
  try {
    const items = await listOsfBoardBucketDisplay(workingItemIds);
    return { ok: true, items };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unable to load bucket item details.",
    };
  }
}

export async function sendOsfBoardAllocationAction(input: {
  workingItemId: string;
  supplierId: string;
  quantity: string;
}): Promise<{ ok: boolean; error?: string; requestCount?: number }> {
  try {
    const result = await sendOsfBoardRequests({
      allocations: [input],
    });
    revalidatePath("/staff/osf");
    revalidatePath("/staff/requests");
    return { ok: true, requestCount: result.count };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof RequestDomainError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Unable to send request.",
    };
  }
}

export async function sendOsfBoardBulkAllocationAction(input: {
  allocations: Array<{
    workingItemId: string;
    supplierId: string;
    quantity: string;
  }>;
  expectedDeliveryDate?: string;
  cashPriceWorkingItemIds?: string[];
}): Promise<{ ok: boolean; error?: string; requestCount?: number }> {
  try {
    const result = await sendOsfBoardRequests({
      allocations: input.allocations,
      expectedDeliveryDate: input.expectedDeliveryDate || undefined,
      cashPriceWorkingItemIds: input.cashPriceWorkingItemIds,
    });
    revalidatePath("/staff/osf");
    revalidatePath("/staff/requests");
    return { ok: true, requestCount: result.count };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof RequestDomainError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Unable to send request.",
    };
  }
}
