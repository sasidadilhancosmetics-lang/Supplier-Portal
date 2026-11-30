"use client";

import { useActionState } from "react";

import { createDurableCredentialAction, type DurableCredentialState } from "@/app/admin/settings/integrations/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function DurableCredentialForm() {
  const [state, action, pending] = useActionState(
    createDurableCredentialAction,
    {} as DurableCredentialState,
  );

  return (
    <form action={action} className="space-y-3 rounded-lg border border-dashed p-4">
      <div className="space-y-1">
        <h3 className="font-medium">Durable Cosmo sync credential</h3>
        <p className="text-sm text-muted-foreground">
          Long-lived token for always-on Cosmo → Portal push (OSF board and/or catalogue). Rotate by revoking the old credential first.
        </p>
      </div>
      <label className="grid gap-1 text-sm">
        Cosmo company ID
        <input
          name="cosmoCompanyId"
          required
          maxLength={128}
          className="min-h-11 rounded-md border bg-background px-3"
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label className="grid gap-1 text-sm">
        Purpose
        <select name="purpose" defaultValue="OSF_WORKING_SET" className="min-h-11 rounded-md border bg-background px-3">
          <option value="OSF_WORKING_SET">OSF working-set board</option>
          <option value="COMPANY_CATALOGUE">Standing catalogue</option>
          <option value="OSF_REQUIREMENTS">OSF Draft requirements (legacy push)</option>
        </select>
      </label>
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ className: "min-h-11" }))}
      >
        {pending ? "Creating…" : "Create durable credential"}
      </button>
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      {state.token ? (
        <div className="space-y-1" role="status">
          <p className="text-sm font-medium">Copy this token now. It is shown once.</p>
          <code className="block break-all rounded-md bg-muted p-3 text-xs">{state.token}</code>
        </div>
      ) : null}
    </form>
  );
}
