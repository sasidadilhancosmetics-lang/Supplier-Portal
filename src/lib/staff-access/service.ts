import "server-only"

import { requireCanManageStaffPermissions } from "@/lib/auth/guards"
import { isSystemStaffPermissionCode } from "@/lib/auth/staff-permission-codes"
import { prisma } from "@/lib/db"
import { createId } from "@/lib/id"

import { StaffAccessError } from "./errors"
import { ensureCompanySystemPermissions } from "./seed"

function normalizeCode(raw: string) {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
}

export async function listStaffAccessOverview() {
  const admin = await requireCanManageStaffPermissions()
  await ensureCompanySystemPermissions(admin.companyId)

  const [users, roles, permissions, invitations] = await Promise.all([
    prisma.user.findMany({
      where: { companyId: admin.companyId, role: "STAFF" },
      orderBy: [{ email: "asc" }],
      select: {
        id: true,
        email: true,
        name: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        staffRoles: {
          select: { role: { select: { id: true, name: true } } },
        },
        externalIdentities: { select: { id: true }, take: 1 },
      },
    }),
    prisma.staffRole.findMany({
      where: { companyId: admin.companyId },
      orderBy: [{ name: "asc" }],
      select: {
        id: true,
        name: true,
        description: true,
        permissions: {
          select: { permission: { select: { id: true, code: true, label: true } } },
        },
        _count: { select: { users: true } },
      },
    }),
    prisma.staffAccessPermission.findMany({
      where: { companyId: admin.companyId },
      orderBy: [{ isSystem: "desc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        label: true,
        description: true,
        isSystem: true,
        _count: { select: { roles: true } },
      },
    }),
    prisma.staffInvitation.findMany({
      where: { companyId: admin.companyId },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
      select: {
        id: true,
        invitedEmail: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        acceptedAt: true,
        revokedAt: true,
        roles: { select: { role: { select: { id: true, name: true } } } },
      },
    }),
  ])

  return {
    users: users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      linked: user.externalIdentities.length > 0,
      roles: user.staffRoles.map((row) => row.role),
    })),
    roles: roles.map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      userCount: role._count.users,
      permissions: role.permissions.map((row) => row.permission),
    })),
    permissions,
    invitations: invitations.map((invite) => ({
      id: invite.id,
      invitedEmail: invite.invitedEmail,
      status: invite.status,
      expiresAt: invite.expiresAt,
      createdAt: invite.createdAt,
      acceptedAt: invite.acceptedAt,
      revokedAt: invite.revokedAt,
      roles: invite.roles.map((row) => row.role),
    })),
  }
}

export async function createPermission(args: {
  code: string
  label: string
  description?: string
}) {
  const admin = await requireCanManageStaffPermissions()
  await ensureCompanySystemPermissions(admin.companyId)
  const code = normalizeCode(args.code)
  const label = args.label.trim()
  if (!code || code.length < 3) {
    throw new StaffAccessError("VALIDATION", "Enter a permission code (letters, numbers, underscores).")
  }
  if (!label) {
    throw new StaffAccessError("VALIDATION", "Enter a permission label.")
  }

  try {
    return await prisma.staffAccessPermission.create({
      data: {
        id: createId(),
        companyId: admin.companyId,
        code,
        label,
        description: args.description?.trim() || null,
        isSystem: isSystemStaffPermissionCode(code),
      },
      select: { id: true, code: true, label: true },
    })
  } catch {
    throw new StaffAccessError("CONFLICT", "That permission code already exists.")
  }
}

export async function updatePermission(args: {
  permissionId: string
  label: string
  description?: string
}) {
  const admin = await requireCanManageStaffPermissions()
  const label = args.label.trim()
  if (!label) {
    throw new StaffAccessError("VALIDATION", "Enter a permission label.")
  }
  const existing = await prisma.staffAccessPermission.findFirst({
    where: { id: args.permissionId, companyId: admin.companyId },
  })
  if (!existing) throw new StaffAccessError("NOT_FOUND", "Permission not found.")

  return prisma.staffAccessPermission.update({
    where: { id: existing.id },
    data: {
      label,
      description: args.description?.trim() || null,
    },
    select: { id: true, code: true, label: true },
  })
}

export async function deletePermission(permissionId: string) {
  const admin = await requireCanManageStaffPermissions()
  const existing = await prisma.staffAccessPermission.findFirst({
    where: { id: permissionId, companyId: admin.companyId },
    include: { _count: { select: { roles: true } } },
  })
  if (!existing) throw new StaffAccessError("NOT_FOUND", "Permission not found.")
  if (existing.isSystem) {
    throw new StaffAccessError("VALIDATION", "System permissions cannot be deleted.")
  }
  if (existing._count.roles > 0) {
    throw new StaffAccessError("VALIDATION", "Remove this permission from roles first.")
  }
  await prisma.staffAccessPermission.delete({ where: { id: existing.id } })
  return { id: existing.id }
}

export async function createRole(args: {
  name: string
  description?: string
  permissionIds: string[]
}) {
  const admin = await requireCanManageStaffPermissions()
  await ensureCompanySystemPermissions(admin.companyId)
  const name = args.name.trim()
  if (!name) throw new StaffAccessError("VALIDATION", "Enter a role name.")

  const permissionIds = [...new Set(args.permissionIds)]
  if (permissionIds.length) {
    const count = await prisma.staffAccessPermission.count({
      where: { companyId: admin.companyId, id: { in: permissionIds } },
    })
    if (count !== permissionIds.length) {
      throw new StaffAccessError("VALIDATION", "One or more permissions are invalid.")
    }
  }

  try {
    const roleId = createId()
    await prisma.staffRole.create({
      data: {
        id: roleId,
        companyId: admin.companyId,
        name,
        description: args.description?.trim() || null,
        permissions: {
          create: permissionIds.map((permissionId) => ({
            id: createId(),
            permissionId,
          })),
        },
      },
    })
    return { id: roleId }
  } catch {
    throw new StaffAccessError("CONFLICT", "A role with that name already exists.")
  }
}

export async function updateRole(args: {
  roleId: string
  name: string
  description?: string
  permissionIds: string[]
}) {
  const admin = await requireCanManageStaffPermissions()
  const role = await prisma.staffRole.findFirst({
    where: { id: args.roleId, companyId: admin.companyId },
  })
  if (!role) throw new StaffAccessError("NOT_FOUND", "Role not found.")

  const name = args.name.trim()
  if (!name) throw new StaffAccessError("VALIDATION", "Enter a role name.")
  const permissionIds = [...new Set(args.permissionIds)]
  if (permissionIds.length) {
    const count = await prisma.staffAccessPermission.count({
      where: { companyId: admin.companyId, id: { in: permissionIds } },
    })
    if (count !== permissionIds.length) {
      throw new StaffAccessError("VALIDATION", "One or more permissions are invalid.")
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.staffRole.update({
      where: { id: role.id },
      data: {
        name,
        description: args.description?.trim() || null,
      },
    })
    await tx.staffRolePermission.deleteMany({ where: { roleId: role.id } })
    if (permissionIds.length) {
      await tx.staffRolePermission.createMany({
        data: permissionIds.map((permissionId) => ({
          id: createId(),
          roleId: role.id,
          permissionId,
        })),
      })
    }
  })
  return { id: role.id }
}

export async function deleteRole(roleId: string) {
  const admin = await requireCanManageStaffPermissions()
  const role = await prisma.staffRole.findFirst({
    where: { id: roleId, companyId: admin.companyId },
    include: { _count: { select: { users: true, invitations: true } } },
  })
  if (!role) throw new StaffAccessError("NOT_FOUND", "Role not found.")
  if (role._count.users > 0 || role._count.invitations > 0) {
    throw new StaffAccessError(
      "VALIDATION",
      "Unassign this role from users and pending invites before deleting.",
    )
  }
  await prisma.staffRole.delete({ where: { id: role.id } })
  return { id: role.id }
}

export async function setStaffUserRoles(args: {
  userId: string
  roleIds: string[]
}) {
  const admin = await requireCanManageStaffPermissions()
  const user = await prisma.user.findFirst({
    where: { id: args.userId, companyId: admin.companyId, role: "STAFF" },
  })
  if (!user) throw new StaffAccessError("NOT_FOUND", "Staff user not found.")

  const roleIds = [...new Set(args.roleIds)]
  if (roleIds.length) {
    const count = await prisma.staffRole.count({
      where: { companyId: admin.companyId, id: { in: roleIds } },
    })
    if (count !== roleIds.length) {
      throw new StaffAccessError("VALIDATION", "One or more roles are invalid.")
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.userStaffRole.deleteMany({ where: { userId: user.id } })
    if (roleIds.length) {
      await tx.userStaffRole.createMany({
        data: roleIds.map((roleId) => ({
          id: createId(),
          userId: user.id,
          roleId,
        })),
      })
    }
  })
  return { id: user.id }
}

export async function setStaffUserActive(args: {
  userId: string
  isActive: boolean
}) {
  const admin = await requireCanManageStaffPermissions()
  const user = await prisma.user.findFirst({
    where: { id: args.userId, companyId: admin.companyId, role: "STAFF" },
  })
  if (!user) throw new StaffAccessError("NOT_FOUND", "Staff user not found.")

  await prisma.user.update({
    where: { id: user.id },
    data: { isActive: args.isActive },
  })
  return { id: user.id, isActive: args.isActive }
}
