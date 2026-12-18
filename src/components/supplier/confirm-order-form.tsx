"use client";

import { useActionState, useMemo, useState } from "react";

import {
  confirmPurchaseOrderAction,
  type ConfirmOrderActionResult,
} from "@/app/supplier/orders/actions";
import { buttonVariants } from "@/components/ui/button";
import { todayCalendarDateInPortalTz } from "@/lib/dates";
import { cn } from "@/lib/utils";

type ConfirmLine = {
  id: string;
  label: string;
  quantity: string;
  /** Ordered at the cash price — credit period does not apply. */
  isCash?: boolean;
};

export function ConfirmOrderForm({
  purchaseOrderId,
  orderNumber,
  defaultDeliveryDate = "",
  lines,
}: {
  purchaseOrderId: string;
  orderNumber: string;
  /** Date promised in the availability reply; confirming then also plans delivery. */
  defaultDeliveryDate?: string;
  lines: ConfirmLine[];
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creditChoice, setCreditChoice] = useState<"7" | "14" | "other">("7");
  const [creditOther, setCreditOther] = useState("");
  const [selected, setSelected] = useState(() => new Set(lines.map((line) => line.id)));
  const [state, action, pending] = useActionState(
    confirmPurchaseOrderAction,
    undefined as ConfirmOrderActionResult | undefined,
  );

  const allSelected = selected.size === lines.length && lines.length > 0;
  const selectedCount = selected.size;
  const showDialog = dialogOpen && !state?.ok;

  const selectedLines = useMemo(
    () => lines.filter((line) => selected.has(line.id)),
    [lines, selected],
  );

  // Cash lines carry no credit; ask only when any confirmed line is on credit.
  const needsCredit = selectedLines.some((line) => !line.isCash);
  const creditDays = creditChoice === "other" ? creditOther.trim() : creditChoice;
  const creditInvalid = needsCredit && !/^\d{1,3}$/.test(creditDays);

  const handleToggle = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const handleSelectAll = (checked: boolean) => {
    setSelected(checked ? new Set(lines.map((line) => line.id)) : new Set())
  }

  return (
    <div className="flex flex-col gap-3">
      {state?.ok ? (
        <p
          role="status"
          className="rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-sm text-foreground"
        >
          Order {state.orderNumber} confirmed.
        </p>
      ) : null}

      {state && !state.ok ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {state.message}
        </p>
      ) : null}

      {!state?.ok ? (
        <>
          <fieldset className="space-y-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Items to confirm</legend>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(event) => handleSelectAll(event.target.checked)}
                disabled={pending}
              />
              Select all
            </label>
            {lines.map((line) => (
              <label key={line.id} className="flex min-h-11 items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selected.has(line.id)}
                  onChange={(event) => handleToggle(line.id, event.target.checked)}
                  disabled={pending}
                />
                <span>
                  <span className="font-medium">{line.label}</span>
                  <span className="block text-muted-foreground">Qty {line.quantity}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <button
            type="button"
            className={cn(buttonVariants({ className: "min-h-11 w-full sm:w-fit" }))}
            onClick={() => setDialogOpen(true)}
            disabled={pending || selectedCount === 0}
          >
            {allSelected ? "Confirm entire order" : `Confirm ${selectedCount} selected item${selectedCount === 1 ? "" : "s"}`}
          </button>

          {showDialog ? (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-order-title"
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
            >
              <div className="brand-logo-enter w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-lg">
                <h2
                  id="confirm-order-title"
                  className="text-lg font-semibold tracking-tight"
                >
                  Confirm order {orderNumber}?
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {allSelected
                    ? "This confirms the entire purchase order. Quantities will not change."
                    : `Only ${selectedCount} selected line${selectedCount === 1 ? "" : "s"} will be confirmed. Unselected lines are cancelled and released.`}
                </p>
                {!allSelected ? (
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {selectedLines.map((line) => (
                      <li key={line.id}>{line.label}</li>
                    ))}
                  </ul>
                ) : null}
                <form action={action} className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-end">
                  {needsCredit ? (
                    <fieldset className="flex w-full flex-col gap-2 text-sm">
                      <legend className="font-medium">Credit period you give the company</legend>
                      <div className="flex flex-wrap gap-2">
                        {(["7", "14", "other"] as const).map((choice) => (
                          <label
                            key={choice}
                            className={cn(
                              "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3",
                              creditChoice === choice && "border-primary bg-primary/10",
                            )}
                          >
                            <input
                              type="radio"
                              name="creditChoice"
                              checked={creditChoice === choice}
                              onChange={() => setCreditChoice(choice)}
                              disabled={pending}
                            />
                            {choice === "other" ? "Other" : `${choice} days`}
                          </label>
                        ))}
                      </div>
                      {creditChoice === "other" ? (
                        <input
                          inputMode="numeric"
                          value={creditOther}
                          onChange={(event) => setCreditOther(event.target.value)}
                          placeholder="Number of days"
                          aria-label="Credit period in days"
                          disabled={pending}
                          className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base"
                        />
                      ) : null}
                      <input type="hidden" name="creditDays" value={creditInvalid ? "" : creditDays} />
                    </fieldset>
                  ) : null}
                  {defaultDeliveryDate ? (
                    // Date already promised: confirming schedules delivery for it, no second step.
                    <input type="hidden" name="deliveryDate" value="" />
                  ) : (
                  <label className="flex w-full flex-col gap-1.5 text-sm">
                    <span className="font-medium">Delivery date</span>
                    <input
                      type="date"
                      name="deliveryDate"
                      defaultValue={defaultDeliveryDate}
                      min={todayCalendarDateInPortalTz()}
                      disabled={pending}
                      className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base"
                    />
                    <span className="text-xs text-muted-foreground">
                      {defaultDeliveryDate
                        ? "The date you promised. Change it if needed. "
                        : ""}
                      Confirming plans delivery of the confirmed quantity. Clear the date to plan later.
                    </span>
                  </label>
                  )}
                  <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
                  <input type="hidden" name="purchaseOrderId" value={purchaseOrderId} />
                  {[...selected].map((id) => (
                    <input key={id} type="hidden" name="orderItemId" value={id} />
                  ))}
                  <button
                    type="button"
                    className={cn(
                      buttonVariants({
                        variant: "outline",
                        className: "min-h-11",
                      }),
                    )}
                    onClick={() => setDialogOpen(false)}
                    disabled={pending}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={cn(buttonVariants({ className: "min-h-11" }))}
                    disabled={pending || selectedCount === 0 || creditInvalid}
                  >
                    {pending
                      ? "Confirming…"
                      : allSelected
                        ? "Confirm entire order"
                        : "Confirm selected items"}
                  </button>
                </form>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
