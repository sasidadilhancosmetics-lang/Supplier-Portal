import { expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({
  db: { $transaction: vi.fn(), osfWorkingItem: { findMany: vi.fn() }, supplier: { findMany: vi.fn() } },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/auth/guards", () => ({ requireStaffPermission: vi.fn().mockResolvedValue({ id: "u", companyId: "c" }) }));
vi.mock("@/lib/requirements/mutations", () => ({ confirmRequirementInTransaction: vi.fn() }));
vi.mock("@/lib/requests/distribute-core", () => ({ distributeRequirementInTransaction: vi.fn() }));

import { sendOsfBoardRequests } from "./send-requests";

it("refuses to send to a supplier not linked to Cosmo", async () => {
  db.osfWorkingItem.findMany.mockResolvedValue([{ id: "w", sku: "S", brandId: "b", productId: "p", reorderQty: "5" }]);
  db.supplier.findMany.mockResolvedValue([{ id: "s", name: "Unlinked", externalId: null }]);
  await expect(sendOsfBoardRequests({ allocations: [{ workingItemId: "w", supplierId: "s", quantity: "1" }] }))
    .rejects.toThrow("Cosmo");
  expect(db.$transaction).not.toHaveBeenCalled();
});
