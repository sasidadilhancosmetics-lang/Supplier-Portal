import { requestReference } from "@/lib/requests/reference"

type Item = {
  availabilityOffer: {
    requestItem: { supplierRequest: Parameters<typeof requestReference>[0] }
  } | null
}

/** Request order refs behind a PO. Orders made from a supplier's own offer have none. */
export function RequestRefs({ items }: { items: Item[] }) {
  const refs = new Set(
    items.flatMap((item) => {
      const request = item.availabilityOffer?.requestItem.supplierRequest
      const ref = request ? requestReference(request) : null
      return ref ? [ref] : []
    }),
  )
  return refs.size ? <p className="text-sm text-muted-foreground">Request ref {[...refs].join(", ")}</p> : null
}
