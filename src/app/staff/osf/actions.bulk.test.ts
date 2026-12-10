import { beforeEach, describe, expect, it, vi } from "vitest";

const sendOsfBoardRequests = vi.fn();
const revalidatePath = vi.fn();

vi.mock("@/lib/auth/guards", () => ({ requireStaffPermission: vi.fn() }));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));

vi.mock("@/lib/osf-board/send-requests", () => ({
  sendOsfBoardRequests: (...args: unknown[]) => sendOsfBoardRequests(...args),
}));

vi.mock("@/lib/osf-board/queries", () => ({
  listRecentSuppliersForSku: vi.fn(),
}));

vi.mock("@/lib/osf-board/refresh-from-latest-import", () => ({
  refreshOsfBoardFromLatestImport: vi.fn(),
}));

import { sendOsfBoardBulkAllocationAction } from "./actions";
import { RequestDomainError } from "@/lib/requests/errors";

describe("sendOsfBoardBulkAllocationAction", () => {
  beforeEach(() => {
    sendOsfBoardRequests.mockReset();
    revalidatePath.mockReset();
  });

  it("forwards the full allocations array to sendOsfBoardRequests", async () => {
    const allocations = [
      { workingItemId: "w1", supplierId: "s1", quantity: "2" },
      { workingItemId: "w2", supplierId: "s1", quantity: "5" },
      { workingItemId: "w2", supplierId: "s2", quantity: "1" },
    ];
    sendOsfBoardRequests.mockResolvedValue({ requestIds: ["r1", "r2"], count: 2 });

    const result = await sendOsfBoardBulkAllocationAction({ allocations });

    expect(sendOsfBoardRequests).toHaveBeenCalledWith({ allocations });
    expect(result).toEqual({ ok: true, requestCount: 2 });
    expect(revalidatePath).toHaveBeenCalledWith("/staff/osf");
    expect(revalidatePath).toHaveBeenCalledWith("/staff/requests");
  });

  it("maps domain errors to ok:false", async () => {
    sendOsfBoardRequests.mockRejectedValue(
      new RequestDomainError("VALIDATION", "Quantity for SKU exceeds reorder qty."),
    );

    const result = await sendOsfBoardBulkAllocationAction({
      allocations: [{ workingItemId: "w1", supplierId: "s1", quantity: "999" }],
    });

    expect(result).toEqual({
      ok: false,
      error: "Quantity for SKU exceeds reorder qty.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
