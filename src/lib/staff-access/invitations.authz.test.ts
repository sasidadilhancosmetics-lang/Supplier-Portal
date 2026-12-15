import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

vi.mock("@/lib/auth/guards", () => ({
  requireCanManageStaffPermissions: vi.fn(),
}))

vi.mock("@/lib/auth/auth0-session", () => ({
  getAuth0Session: vi.fn(),
}))

vi.mock("@/lib/staff-access/seed", () => ({
  ensureCompanySystemPermissions: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/lib/db", () => ({
  prisma: {
    staffRole: { count: vi.fn() },
    user: { findFirst: vi.fn(), create: vi.fn() },
    staffInvitation: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    externalIdentity: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    userStaffRole: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      const { prisma } = await import("@/lib/db")
      return fn(prisma)
    }),
  },
}))

import { AuthorizationError } from "@/lib/auth/errors"
import { getAuth0Session } from "@/lib/auth/auth0-session"
import { requireCanManageStaffPermissions } from "@/lib/auth/guards"
import { prisma } from "@/lib/db"
import { InvitationError } from "@/lib/invitations/errors"
import {
  acceptStaffInvitation,
  createStaffInvitation,
  revokeStaffInvitation,
} from "./invitations"

const requireManageMock = vi.mocked(requireCanManageStaffPermissions)
const getSessionMock = vi.mocked(getAuth0Session)

const adminUser = {
  id: "usr_admin",
  companyId: "co_1",
  role: "ADMIN" as const,
  supplierId: null,
  email: "admin@example.com",
  name: "Admin",
  isActive: true,
}

describe("staff invitation authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireManageMock.mockResolvedValue(adminUser)
  })

  it("rejects invite create when not admin", async () => {
    requireManageMock.mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"))
    await expect(
      createStaffInvitation({ email: "staff@example.com" }),
    ).rejects.toBeInstanceOf(AuthorizationError)
  })

  it("rejects revoke when not admin", async () => {
    requireManageMock.mockRejectedValueOnce(new AuthorizationError("FORBIDDEN"))
    await expect(revokeStaffInvitation("inv_1")).rejects.toBeInstanceOf(
      AuthorizationError,
    )
  })

  it("returns NOT_FOUND for invite outside company", async () => {
    vi.mocked(prisma.staffInvitation.findFirst).mockResolvedValue(null)
    await expect(revokeStaffInvitation("inv_other")).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })

  it("does not need a verified email, but the email must still match", async () => {
    getSessionMock.mockResolvedValue({
      user: {
        sub: "auth0|1",
        email: "other@example.com",
        email_verified: false,
        iss: "https://example.auth0.com/",
      },
    } as never)
    vi.mocked(prisma.staffInvitation.findUnique).mockResolvedValue({
      id: "inv_1",
      companyId: "co_1",
      invitedEmail: "staff@example.com",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60_000),
      roles: [],
    } as never)

    await expect(acceptStaffInvitation("token-long-enough-12")).rejects.toMatchObject({
      code: "EMAIL_MISMATCH",
    })
  })

  it("blocks accept on email mismatch", async () => {
    getSessionMock.mockResolvedValue({
      user: {
        sub: "auth0|1",
        email: "other@example.com",
        email_verified: true,
        iss: "https://example.auth0.com/",
      },
    } as never)
    vi.mocked(prisma.staffInvitation.findUnique).mockResolvedValue({
      id: "inv_1",
      companyId: "co_1",
      invitedEmail: "staff@example.com",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60_000),
      roles: [],
    } as never)

    await expect(acceptStaffInvitation("token-long-enough-12")).rejects.toBeInstanceOf(
      InvitationError,
    )
  })
})
