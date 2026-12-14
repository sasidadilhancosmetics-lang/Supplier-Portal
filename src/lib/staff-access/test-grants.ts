import type { PrismaClient } from "@/generated/prisma/client"
import { SYSTEM_STAFF_PERMISSIONS } from "@/lib/auth/staff-permission-codes"
import { createId } from "@/lib/id"

type GrantDb = Pick<
  PrismaClient,
  "staffAccessPermission" | "staffRole" | "userStaffRole"
>

/**
 * Integration-test helper: grant permission codes to a STAFF user via a dedicated role.
 * Call after the company + user exist. Cleanup with `revokeTestStaffGrants`.
 */
export async function grantTestStaffPermissionCodes(
  prisma: GrantDb,
  args: {
    companyId: string
    userId: string
    codes: readonly string[]
    roleName: string
  },
) {
  const codes = [...new Set(args.codes)]
  if (!codes.length) return

  const existing = await prisma.staffAccessPermission.findMany({
    where: { companyId: args.companyId, code: { in: codes } },
    select: { id: true, code: true },
  })
  const have = new Set(existing.map((row) => row.code))
  const missing = codes.filter((code) => !have.has(code))
  if (missing.length) {
    const labelByCode = new Map<string, string>(
      SYSTEM_STAFF_PERMISSIONS.map((row) => [row.code, row.label]),
    )
    const now = new Date()
    await prisma.staffAccessPermission.createMany({
      data: missing.map((code) => ({
        id: createId(),
        companyId: args.companyId,
        code,
        label: labelByCode.get(code) ?? code,
        isSystem: labelByCode.has(code),
        createdAt: now,
        updatedAt: now,
      })),
      skipDuplicates: true,
    })
  }

  const permissions = await prisma.staffAccessPermission.findMany({
    where: { companyId: args.companyId, code: { in: codes } },
    select: { id: true, code: true },
  })
  if (permissions.length !== codes.length) {
    throw new Error(`Missing StaffAccessPermission rows for ${codes.join(",")}`)
  }

  const role = await prisma.staffRole.create({
    data: {
      id: createId(),
      companyId: args.companyId,
      name: args.roleName,
      permissions: {
        create: permissions.map((permission) => ({
          id: createId(),
          permissionId: permission.id,
        })),
      },
    },
    select: { id: true },
  })

  await prisma.userStaffRole.create({
    data: {
      id: createId(),
      userId: args.userId,
      roleId: role.id,
    },
  })

  return role.id
}

export async function revokeTestStaffGrants(
  prisma: GrantDb,
  args: { userIds: string[] },
) {
  const userIds = [...new Set(args.userIds)]
  if (!userIds.length) return

  await prisma.userStaffRole.deleteMany({
    where: { userId: { in: userIds } },
  })
  await prisma.staffRole.deleteMany({
    where: {
      users: { none: {} },
      name: { startsWith: "test-role:" },
    },
  })
}
