import "server-only"

import { prisma } from "@/lib/db"
import { createId } from "@/lib/id"

/**
 * Reserved role that marks "full admin access" on a staff invitation (the invitation has no
 * role column). Accepting it sets User.role = ADMIN; it never grants staff permissions itself.
 */
export const ADMIN_ACCESS_ROLE_NAME = "Administrator (full admin access)"

export const isAdminAccessRoleName = (name: string) =>
  name.trim().toLowerCase() === ADMIN_ACCESS_ROLE_NAME.toLowerCase()

export async function ensureAdminAccessRole(companyId: string) {
  const find = () =>
    prisma.staffRole.findFirst({
      where: { companyId, name: ADMIN_ACCESS_ROLE_NAME },
      select: { id: true },
    })
  const existing = await find()
  if (existing) return existing.id
  try {
    const created = await prisma.staffRole.create({
      data: {
        id: createId(),
        companyId,
        name: ADMIN_ACCESS_ROLE_NAME,
        description: "Marks an invitation as full admin access.",
      },
      select: { id: true },
    })
    return created.id
  } catch {
    // A concurrent invite created it first.
    const raced = await find()
    if (raced) return raced.id
    throw new Error("Could not create the admin access role.")
  }
}
