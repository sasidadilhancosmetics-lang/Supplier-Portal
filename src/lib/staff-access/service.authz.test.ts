import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

vi.mock("@/lib/auth/guards", () => ({
  requireCanManageStaffPermissions: vi.fn(),
}))

vi.mock("@/lib/staff-access/seed", () => ({
  ensureCompanySystemPermissions: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/lib/db", () => ({
  prisma: {
    staffAccessPermission: {
      create: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    staffRole: {
      create: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    staffRolePermission: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    userStaffRole: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    user: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    staffInvitation: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      const { prisma } = await import("@/lib/db")
      return fn(prisma)
    }),
  },
}))

import { AuthorizationError } from "@/lib/auth/errors"
import { requireCanManageStaffPermissions } from "@/lib/auth/guards"
import { prisma } from "@/lib/db"
import { StaffAccessError } from "./errors"
import {
  createPermission,
  createRole,
  deletePermission,
  setStaffUserRoles,
} from "./service"

const requireManageMock = vi.mocked(requireCanManageStaffPermissions)

const adminUser = {
  id: "usr_admin",
  companyId: "co_1",
  role: "ADMIN" as const,
  supplierId: null,
  email: "admin@example.com",
  name: "Admin",
  isActive: true,
}

describe("staff-access service authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireManageMock.mockResolvedValue(adminUser)
  })

  it("rejects permission create when not admin", async () => {
    requireManageMock.mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"))
    await expect(
      createPermission({ code: "CUSTOM", label: "Custom" }),
    ).rejects.toBeInstanceOf(AuthorizationError)
  })

  it("rejects role create when not admin", async () => {
    requireManageMock.mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"))
    await expect(
      createRole({ name: "Buyer", permissionIds: [] }),
    ).rejects.toBeInstanceOf(AuthorizationError)
  })

  it("rejects assign roles when not admin", async () => {
    requireManageMock.mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"))
    await expect(
      setStaffUserRoles({ userId: "usr_1", roleIds: [] }),
    ).rejects.toBeInstanceOf(AuthorizationError)
  })

  it("returns NOT_FOUND for permission in another company", async () => {
    vi.mocked(prisma.staffAccessPermission.findFirst).mockResolvedValue(null)
    await expect(deletePermission("perm_other")).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })

  it("returns NOT_FOUND when assigning roles to missing staff", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null)
    await expect(
      setStaffUserRoles({ userId: "usr_missing", roleIds: ["role_1"] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("blocks deleting system permissions", async () => {
    vi.mocked(prisma.staffAccessPermission.findFirst).mockResolvedValue({
      id: "perm_1",
      companyId: "co_1",
      isSystem: true,
      _count: { roles: 0 },
    } as never)
    await expect(deletePermission("perm_1")).rejects.toBeInstanceOf(StaffAccessError)
  })

  it("rejects cross-company role ids on assign", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      id: "usr_staff",
      companyId: "co_1",
      role: "STAFF",
    } as never)
    vi.mocked(prisma.staffRole.count).mockResolvedValue(0)
    await expect(
      setStaffUserRoles({ userId: "usr_staff", roleIds: ["role_other"] }),
    ).rejects.toMatchObject({ code: "VALIDATION" })
  })
})
