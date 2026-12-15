import "server-only"

import { requireStaffPermission } from "@/lib/auth/guards"
import { prisma } from "@/lib/db"

const MAX_ROWS = 300

/** Latest supplier-entered catalogue price per supplier + product, for company staff/admin. */
export async function listSupplierCataloguePrices(args: { supplierId?: string; q?: string }) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST")
  const q = args.q?.trim()

  const rows = await prisma.supplierCataloguePriceRevision.findMany({
    where: {
      companyId: user.companyId,
      ...(args.supplierId ? { supplierId: args.supplierId } : {}),
      ...(q
        ? {
            product: {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { sku: { contains: q, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    },
    // Newest revision first within each supplier+product, then keep only that one.
    orderBy: [{ supplierId: "asc" }, { productId: "asc" }, { revision: "desc" }],
    distinct: ["supplierId", "productId"],
    take: MAX_ROWS,
    select: {
      id: true,
      revision: true,
      unitPrice: true,
      currencyCode: true,
      unitOfMeasure: true,
      moq: true,
      createdAt: true,
      supplier: { select: { id: true, name: true } },
      product: { select: { id: true, name: true, sku: true } },
    },
  })

  const suppliers = await prisma.supplier.findMany({
    where: { companyId: user.companyId },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })

  return { rows, suppliers, truncated: rows.length === MAX_ROWS }
}
