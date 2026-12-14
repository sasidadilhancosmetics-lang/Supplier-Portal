import "server-only"

import { prisma } from "@/lib/db"
import { createId } from "@/lib/id"
import { SYSTEM_STAFF_PERMISSIONS } from "@/lib/auth/staff-permission-codes"

/** Ensure the company has the system permission catalog rows. */
export async function ensureCompanySystemPermissions(companyId: string) {
  const existing = await prisma.staffAccessPermission.findMany({
    where: { companyId, isSystem: true },
    select: { code: true },
  })
  const have = new Set(existing.map((row) => row.code))
  const missing = SYSTEM_STAFF_PERMISSIONS.filter((row) => !have.has(row.code))
  if (!missing.length) return

  const now = new Date()
  await prisma.staffAccessPermission.createMany({
    data: missing.map((row) => ({
      id: createId(),
      companyId,
      code: row.code,
      label: row.label,
      isSystem: true,
      createdAt: now,
      updatedAt: now,
    })),
    skipDuplicates: true,
  })
}
