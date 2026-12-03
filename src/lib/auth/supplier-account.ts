import "server-only"

import { cache } from "react"

import type {
  SupplierRegistrationSource,
  SupplierStatus,
} from "@/generated/prisma/client"

import { prisma } from "@/lib/db"

export type SupplierAccountRow = {
  id: string
  name: string
  status: SupplierStatus
  rejectionReason: string | null
  registrationSource: SupplierRegistrationSource
}

async function loadSupplierAccountUncached(
  supplierId: string,
  companyId: string,
): Promise<SupplierAccountRow | null> {
  return prisma.supplier.findFirst({
    where: { id: supplierId, companyId },
    select: {
      id: true,
      name: true,
      status: true,
      rejectionReason: true,
      registrationSource: true,
    },
  })
}

/**
 * One supplier row per request — shared by supplier layout status UI and
 * requireSupplier ACTIVE checks (avoids 2–4 identical findFirst calls).
 */
export const loadSupplierAccount: (
  supplierId: string,
  companyId: string,
) => Promise<SupplierAccountRow | null> = process.env.VITEST
  ? loadSupplierAccountUncached
  : cache(loadSupplierAccountUncached)
