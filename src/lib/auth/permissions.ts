import "server-only";

import { cache } from "react";

import type { StaffPermissionCode } from "@/generated/prisma/client";

import { prisma } from "@/lib/db";

/**
 * Load StaffPermission codes for a user from Postgres.
 * Empty set means deny-by-default for staff permission checks.
 * Memoized per request so header nav and page guards share one query.
 */
async function loadStaffPermissionCodesUncached(
  userId: string,
): Promise<Set<StaffPermissionCode>> {
  const rows = await prisma.staffPermission.findMany({
    where: { userId },
    select: { code: true },
  });

  return new Set(rows.map((row) => row.code));
}

export const loadStaffPermissionCodes: (
  userId: string,
) => Promise<Set<StaffPermissionCode>> = process.env.VITEST
  ? loadStaffPermissionCodesUncached
  : cache(loadStaffPermissionCodesUncached);
