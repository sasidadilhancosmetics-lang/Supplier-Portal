export function CancelledNotice({ partial, reason }: { partial: boolean; reason: string | null }) {
  return (
    <div role="status" className="rounded-lg border-2 border-destructive bg-destructive/10 p-4 [overflow-wrap:anywhere]">
      <p className="text-lg font-bold text-destructive">
        {partial ? "Order partially cancelled" : "Order cancelled"}
      </p>
      {reason ? (
        <p className="mt-1 whitespace-pre-wrap text-base font-bold text-foreground">
          Reason: {reason}
        </p>
      ) : null}
    </div>
  )
}
