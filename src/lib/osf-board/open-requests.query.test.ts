import { expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({ db: { requestItem: { findMany: vi.fn() } } }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/requests/distribute-core", () => ({ ACTIVE_REQUEST_STATUSES: ["NEW"] }));

import { listOpenRequestProductIds } from "./open-requests";

it("lists a supplier's open requested products within the company only", async () => {
  db.requestItem.findMany.mockResolvedValue([{ productId: "p1" }]);
  expect(await listOpenRequestProductIds("company", "supplier")).toEqual(["p1"]);
  expect(db.requestItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      companyId: "company",
      supplierRequest: { companyId: "company", supplierId: "supplier", status: { in: ["NEW"] } },
    }),
  }));
});
