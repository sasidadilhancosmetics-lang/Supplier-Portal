import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

vi.mock("@/lib/auth/guards", () => ({
  requireStaffPermission: vi.fn(),
}))

const supplierFindFirst = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        supplier: { findFirst: supplierFindFirst },
      }
      return fn(tx)
    }),
  },
}))

vi.mock("./idempotency", () => ({
  hashAllocatePayload: vi.fn(() => "hash"),
  claimAllocateIdempotency: vi.fn(async () => ({
    kind: "claimed",
    scope: "s",
    key: "k",
    requestHash: "hash",
  })),
  completeAllocateIdempotency: vi.fn(),
}))

import { requireStaffPermission } from "@/lib/auth/guards"
import { allocatePurchaseOrderForUser } from "./allocate"
import { OrderDomainError } from "./errors"

const requirePerm = vi.mocked(requireStaffPermission)

describe("allocate Cosmo link gate", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requirePerm.mockResolvedValue({
      id: "u1",
      companyId: "co_1",
      role: "STAFF",
      supplierId: null,
      email: "s@x.com",
      name: "Staff",
      isActive: true,
    })
  })

  it("rejects allocate when supplier has no Cosmo externalId", async () => {
    supplierFindFirst.mockResolvedValue({
      id: "sup_1",
      externalId: null,
      status: "ACTIVE",
    })

    await expect(
      allocatePurchaseOrderForUser(
        {
          id: "u1",
          companyId: "co_1",
          role: "STAFF",
          supplierId: null,
          email: "s@x.com",
          name: "Staff",
          isActive: true,
        },
        {
          idempotencyKey: "11111111-1111-4111-8111-111111111111",
          supplierId: "sup_1",
          lines: [{ availabilityOfferId: "off_1", quantity: "1" }],
        },
      ),
    ).rejects.toMatchObject({ code: "COSMO_NOT_LINKED" } satisfies Partial<OrderDomainError>)
  })
})
