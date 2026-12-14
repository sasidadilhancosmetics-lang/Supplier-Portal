import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/db";

import type { StaffPermissionCode } from "./staff-permission-codes";

/**
 * Load effective staff permission codes from assigned roles.
 * Empty set means deny-by-default. Memoized per request.
 */
async function loadStaffPermissionCodesUncached(
  userId: string,
): Promise<Set<StaffPermissionCode>> {
  const rows = await prisma.userStaffRole.findMany({
    where: { userId },
    select: {
      role: {
        select: {
          permissions: {
            select: { permission: { select: { code: true } } },
          },
        },
      },
    },
  });

  const codes = new Set<StaffPermissionCode>();
  for (const row of rows) {
    for (const link of row.role.permissions) {
      codes.add(link.permission.code as StaffPermissionCode);
    }
  }
  return codes;
}

export const loadStaffPermissionCodes: (
  userId: string,
) => Promise<Set<StaffPermissionCode>> = process.env.VITEST
  ? loadStaffPermissionCodesUncached
  : cache(loadStaffPermissionCodesUncached);
