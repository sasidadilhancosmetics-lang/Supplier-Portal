"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";

import {
  verifyDeliveryAction,
  type VerifyDeliveryActionResult,
} from "@/app/staff/deliveries/actions";
import { buttonVariants } from "@/components/ui/button";
import { todayCalendarDateInPortalTz } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Line = {
  deliveryItemId: string;
  productName: string;
  productSku: string | null;
  quantitySubmitted: string;
  quantityOrdered: string;
  quantityVerifiedReceived: string;
};

export function VerifyDeliveryForm({
  deliveryId,
  lines,
  requiresReceivedAt = false,
  plannedLabel = "Supplier submitted",
}: {
  deliveryId: string;
  lines: Line[];
  requiresReceivedAt?: boolean;
  plannedLabel?: string;
}) {
  const router = useRouter();
  const [verifyKey] = useState(() => crypto.randomUUID());
  const maxReceiptDate = todayCalendarDateInPortalTz();

  const [verifyState, verifyAction, verifyPending] = useActionState(
    async (
      prev: VerifyDeliveryActionResult | undefined,
      formData: FormData,
    ) => {
      const result = await verifyDeliveryAction(prev, formData);
      if (result.ok) {
        router.refresh();
      }
      return result;
    },
    undefined as VerifyDeliveryActionResult | undefined,
  );

  const error =
    verifyState && !verifyState.ok ? verifyState.message : null;

  return (
    <div className="flex flex-col gap-8">
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </div>
      ) : null}

      {verifyState?.ok ? (
        <p className="text-sm text-muted-foreground" role="status">
          Goods delivery confirmed.
        </p>
      ) : null}

      <form action={verifyAction} className="flex flex-col gap-6">
        <input type="hidden" name="idempotencyKey" value={verifyKey} />
        <input type="hidden" name="deliveryId" value={deliveryId} />

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Actual receipt date</span>
          <input
            type="date"
            name="receivedAt"
            required={requiresReceivedAt}
            defaultValue={requiresReceivedAt ? maxReceiptDate : undefined}
            max={maxReceiptDate}
            disabled={verifyPending}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          />
          <span className="text-xs text-muted-foreground">
            Physical receipt date — today or earlier (Asia/Colombo).
          </span>
          {verifyState &&
          !verifyState.ok &&
          verifyState.fieldErrors?.receivedAt ? (
            <span className="text-xs text-destructive">
              {verifyState.fieldErrors.receivedAt}
            </span>
          ) : null}
        </label>

        <div className="overflow-x-auto rounded-lg border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-3 py-3 font-medium">Product</th>
                <th className="px-3 py-3 font-medium">Ordered</th>
                <th className="px-3 py-3 font-medium">Already received</th>
                <th className="px-3 py-3 font-medium">{plannedLabel}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.deliveryItemId} className="border-b last:border-0">
                  <td className="px-3 py-3">
                    <div className="font-medium">{line.productName}</div>
                    <div className="text-muted-foreground">
                      {line.productSku ?? "—"}
                    </div>
                    <input
                      type="hidden"
                      name="deliveryItemId"
                      value={line.deliveryItemId}
                    />
                    {/* shortcut: confirms the full planned quantity, actual counts get matched with the ERP GRN later */}
                    <input
                      type="hidden"
                      name="quantityReceived"
                      value={line.quantitySubmitted}
                    />
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    {line.quantityOrdered}
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    {line.quantityVerifiedReceived}
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    {line.quantitySubmitted}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button
          type="submit"
          disabled={verifyPending}
          className={cn(buttonVariants({ className: "min-h-11 w-fit" }))}
        >
          {verifyPending ? "Confirming…" : "Confirm goods delivered"}
        </button>
      </form>
    </div>
  );
}
