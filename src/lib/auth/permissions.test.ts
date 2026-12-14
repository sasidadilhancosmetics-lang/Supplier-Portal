import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

vi.mock("@/lib/db", () => ({
  prisma: {
    userStaffRole: {
      findMany: vi.fn(),
    },
  },
}))

import { prisma } from "@/lib/db"
import { loadStaffPermissionCodes } from "./permissions"

describe("loadStaffPermissionCodes", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("returns empty set when user has no roles", async () => {
    vi.mocked(prisma.userStaffRole.findMany).mockResolvedValue([])
    const codes = await loadStaffPermissionCodes("usr_1")
    expect(codes.size).toBe(0)
  })

  it("unions permission codes across roles", async () => {
    vi.mocked(prisma.userStaffRole.findMany).mockResolvedValue([
      {
        role: {
          permissions: [
            { permission: { code: "ALLOCATE_ORDER" } },
            { permission: { code: "VERIFY_DELIVERY" } },
          ],
        },
      },
      {
        role: {
          permissions: [
            { permission: { code: "VERIFY_DELIVERY" } },
            { permission: { code: "ISSUE_GRN" } },
          ],
        },
      },
    ] as never)

    const codes = await loadStaffPermissionCodes("usr_1")
    expect([...codes].sort()).toEqual([
      "ALLOCATE_ORDER",
      "ISSUE_GRN",
      "VERIFY_DELIVERY",
    ])
  })
})
