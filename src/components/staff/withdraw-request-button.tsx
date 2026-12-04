"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { withdrawSupplierRequestAction } from "@/app/staff/requests/actions"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function WithdrawRequestButton({
  supplierRequestId,
  supplierName,
}: {
  supplierRequestId: string
  supplierName: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const handleWithdraw = () => {
    if (!window.confirm(`Withdraw this request to ${supplierName}? They will be told no reply is needed.`)) return
    startTransition(async () => {
      const result = await withdrawSupplierRequestAction(supplierRequestId)
      setMessage({ ok: result.ok, text: result.message })
      if (result.ok) router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={handleWithdraw}
        className={cn(buttonVariants({ variant: "outline", className: "min-h-11 hover:text-destructive" }))}
      >
        {pending ? "Withdrawing…" : "Withdraw request"}
      </button>
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={cn("text-xs", !message.ok && "text-destructive")}>
          {message.text}
        </p>
      ) : null}
    </div>
  )
}
