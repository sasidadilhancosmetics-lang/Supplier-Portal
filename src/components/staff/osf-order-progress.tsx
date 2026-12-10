import { leftToOrderQty } from "@/lib/osf-board/open-requests-summary"

/** Requested / on order / still to order for one board item. Hidden when nothing is in flight. */
export function OsfOrderProgress({
  reorderQty,
  requestedQty,
  onOrderQty,
}: {
  reorderQty: string
  requestedQty?: string
  onOrderQty?: string
}) {
  const requested = Number(requestedQty ?? 0)
  const onOrder = Number(onOrderQty ?? 0)
  if (!requested && !onOrder) return null

  const cells = [
    ["Requested", requested],
    ["On order", onOrder],
    ["Left to order", Number(leftToOrderQty(reorderQty, onOrderQty))],
  ] as const

  return (
    <dl className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-2 text-center">
      {cells.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
