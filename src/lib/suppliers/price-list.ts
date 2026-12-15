import "server-only"

import { requireStaffPermission } from "@/lib/auth/guards"
import { prisma } from "@/lib/db"
import { approvedProductPhoto } from "@/lib/supplier/catalogue-image"

const MAX_ROWS = 300

/** Suppliers that have entered prices, with how many items and when they last updated. */
export async function listSuppliersWithPrices() {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST")
  const rows = await prisma.$queryRaw<
    { supplierId: string; name: string; items: number; updatedAt: Date }[]
  >`
    SELECT r."supplierId", s.name, count(DISTINCT r."productId")::int AS items, max(r."createdAt") AS "updatedAt"
    FROM "SupplierCataloguePriceRevision" r
    JOIN "Supplier" s ON s.id = r."supplierId" AND s."companyId" = r."companyId"
    WHERE r."companyId" = ${user.companyId}
    GROUP BY r."supplierId", s.name
    ORDER BY lower(s.name)`
  return rows
}

/** Latest supplier-entered price per item for ONE supplier, with photo. */
export async function listSupplierPriceItems(args: { supplierId: string; q?: string }) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST")
  const q = args.q?.trim()

  const supplier = await prisma.supplier.findFirst({
    where: { id: args.supplierId, companyId: user.companyId },
    select: { id: true, name: true },
  })
  if (!supplier) return null

  const rows = await prisma.supplierCataloguePriceRevision.findMany({
    where: {
      companyId: user.companyId,
      supplierId: supplier.id,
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
    // Newest revision first within each product, then keep only that one.
    orderBy: [{ productId: "asc" }, { revision: "desc" }],
    distinct: ["productId"],
    take: MAX_ROWS,
    select: {
      id: true,
      unitPrice: true,
      currencyCode: true,
      unitOfMeasure: true,
      moq: true,
      createdAt: true,
      product: {
        select: {
          id: true,
          name: true,
          sku: true,
          brand: { select: { name: true } },
          catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
        },
      },
    },
  })

  return {
    supplier,
    truncated: rows.length === MAX_ROWS,
    items: rows
      .map(({ product, ...row }) => ({
        ...row,
        unitPrice: row.unitPrice.toString(),
        moq: row.moq?.toString() ?? null,
        product: {
          id: product.id,
          name: product.name,
          sku: product.sku,
          brand: product.brand.name,
          photo: approvedProductPhoto(product.sku, product.catalogueMedia),
        },
      }))
      .sort((a, b) => a.product.name.localeCompare(b.product.name)),
  }
}
