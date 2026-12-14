/**
 * Prisma `where` fragment: STAFF user who holds any of the given permission codes via roles.
 */
export function staffWhereHasAnyPermission(
  companyId: string,
  codes: readonly string[],
) {
  return {
    companyId,
    role: "STAFF" as const,
    isActive: true,
    staffRoles: {
      some: {
        role: {
          companyId,
          permissions: {
            some: {
              permission: {
                companyId,
                code: { in: [...codes] },
              },
            },
          },
        },
      },
    },
  }
}

/**
 * Nested filter for a single permission code (use inside `staffRoles: { some: ... }`).
 */
export function staffRoleSomePermission(code: string) {
  return {
    role: {
      permissions: {
        some: {
          permission: { code },
        },
      },
    },
  }
}
