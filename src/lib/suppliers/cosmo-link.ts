/** Portal supplier is linked when Admin mapped Cosmo `Supplier.id` onto `externalId`. */
export function isSupplierLinkedToCosmo(supplier: {
  externalId: string | null | undefined
}): boolean {
  return Boolean(supplier.externalId?.trim())
}

export const COSMO_LINK_REQUIRED_MESSAGE =
  "Link this supplier to Cosmo OS before placing orders."
