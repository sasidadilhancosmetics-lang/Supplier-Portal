"use client";

import { useActionState, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { ActionResult } from "@/app/admin/suppliers/actions";
import { cn } from "@/lib/utils";

const fieldClass =
  "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function SupplierCosmoCodeForm({
  supplierId,
  currentCode,
  action,
}: {
  supplierId: string;
  currentCode: string | null;
  action: (
    prev: ActionResult | undefined,
    formData: FormData,
  ) => Promise<ActionResult>;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [draft, setDraft] = useState(currentCode ?? "");
  const normalizedDraft = draft.trim().toUpperCase();
  const normalizedCurrent = (currentCode ?? "").trim().toUpperCase();
  const unchanged = normalizedDraft === normalizedCurrent;

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border p-4">
      <div>
        <h2 className="text-base font-medium">Cosmo supplier code</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Map this Portal supplier to the Cosmo Suppliers list code (for example OUT0119).
          Used when loading recent buyers on the OSF board.
        </p>
      </div>
      <input type="hidden" name="supplierId" value={supplierId} />
      <input type="hidden" name="expectedCosmoSupplierCode" value={currentCode ?? ""} />
      {state && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">{state.error}</p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="text-sm text-muted-foreground">Cosmo supplier code saved.</p>
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Code</span>
        <input
          name="cosmoSupplierCode"
          className={fieldClass}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="e.g. OUT0119"
          autoComplete="off"
          spellCheck={false}
          maxLength={32}
        />
      </label>
      <button
        type="submit"
        disabled={pending || unchanged}
        className={cn(buttonVariants({ className: "min-h-11 w-fit" }))}
      >
        {pending ? "Saving…" : "Save code"}
      </button>
    </form>
  );
}
