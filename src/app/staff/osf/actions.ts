"use server";

import { revalidatePath } from "next/cache";

import { listRecentSuppliersForSku } from "@/lib/osf-board/queries";
import { sendOsfBoardRequests } from "@/lib/osf-board/send-requests";
import { RequestDomainError } from "@/lib/requests/errors";

export type RecentSupplierRow = Awaited<ReturnType<typeof listRecentSuppliersForSku>>[number];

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
