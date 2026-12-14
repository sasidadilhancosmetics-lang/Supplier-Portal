import "server-only"

import { requireStaffAreaPage } from "@/lib/auth/guards"
import { loadStaffPermissionCodes } from "@/lib/auth/permissions"
import type { StaffPermissionCode } from "@/lib/auth/staff-permission-codes"
import { prisma } from "@/lib/db"

const LIMIT = 20
const productSelect = { id: true, name: true, sku: true, barcode: true, brand: { select: { name: true } } } as const

/** SKU / barcode lookup. Each section is null when the user lacks its permission. */
export async function searchProductActivity(query: string) {
  const user = await requireStaffAreaPage()
  const { companyId } = user
  const codes = user.role === "ADMIN" ? null : await loadStaffPermissionCodes(user.id)
  const can = (code: StaffPermissionCode) => !codes || codes.has(code)

  const find = (match: "equals" | "contains") =>
    prisma.product.findMany({
      where: {
        companyId,
        OR: [
          { sku: { [match]: query, mode: "insensitive" } },
          { barcode: { [match]: query, mode: "insensitive" } },
        ],
      },
      select: productSelect,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: LIMIT,
    })
  let products = await find("equals")
  if (!products.length) products = await find("contains")
  if (products.length !== 1) return { products, detail: null }

  const productId = products[0].id
  const seesRequests = can("SEND_SUPPLIER_REQUEST")
  const [requests, deliveries, listPrices, offers, orders] = await Promise.all([
    seesRequests
      ? prisma.requestItem.findMany({
          where: { companyId, productId },
          select: {
            id: true,
            quantityRequested: true,
            createdAt: true,
            supplierRequest: { select: { id: true, status: true, supplier: { select: { name: true } } } },
            availabilityOffer: { select: { status: true, quantityDeclared: true } },
          },
          orderBy: { createdAt: "desc" },
          take: LIMIT,
        })
      : null,
    can("VERIFY_DELIVERY")
      ? prisma.deliveryItem.findMany({
          where: { delivery: { companyId, status: { in: ["SUBMITTED", "SCHEDULED"] } }, orderItem: { productId } },
          select: {
            id: true,
            quantityDelivered: true,
            delivery: {
              select: {
                id: true,
                plannedDeliveryAt: true,
                deliveredAt: true,
                purchaseOrder: { select: { orderNumber: true, supplier: { select: { name: true } } } },
              },
            },
          },
          orderBy: { delivery: { plannedDeliveryAt: "asc" } },
        })
      : null,
    seesRequests
      ? prisma.supplierCataloguePriceRevision.findMany({
          where: { companyId, productId },
          select: { supplierId: true, unitPrice: true, supplier: { select: { name: true } } },
          distinct: ["supplierId"],
          orderBy: [{ supplierId: "asc" }, { revision: "desc" }],
        })
      : null,
    seesRequests
      ? prisma.availabilityOffer.findMany({
          where: { unitPrice: { not: null }, requestItem: { companyId, productId } },
          select: { supplierId: true, unitPrice: true, supplier: { select: { name: true } } },
          distinct: ["supplierId"],
          orderBy: [{ supplierId: "asc" }, { updatedAt: "desc" }],
        })
      : null,
    seesRequests
      ? prisma.orderItem.findMany({
          where: { companyId, productId, unitPrice: { not: null }, status: { not: "CANCELLED" } },
          select: { supplierId: true, unitPrice: true, purchaseOrder: { select: { supplier: { select: { name: true } } } } },
          distinct: ["supplierId"],
          orderBy: [{ supplierId: "asc" }, { createdAt: "desc" }],
        })
      : null,
  ])

  let prices = null
  if (listPrices && offers && orders) {
    const bySupplier = new Map<string, { id: string; supplier: string; list?: string; offer?: string; order?: string }>()
    const put = (id: string, supplier: string, key: "list" | "offer" | "order", price: { toString(): string } | null) => {
      const row = bySupplier.get(id) ?? { id, supplier }
      row[key] = price?.toString()
      bySupplier.set(id, row)
    }
    listPrices.forEach((row) => put(row.supplierId, row.supplier.name, "list", row.unitPrice))
    offers.forEach((row) => put(row.supplierId, row.supplier.name, "offer", row.unitPrice))
    orders.forEach((row) => put(row.supplierId, row.purchaseOrder.supplier.name, "order", row.unitPrice))
    prices = [...bySupplier.values()].sort((a, b) => a.supplier.localeCompare(b.supplier))
  }

  return { products, detail: { requests, deliveries, prices } }
}
