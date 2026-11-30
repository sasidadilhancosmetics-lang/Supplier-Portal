"use client";

import { useActionState } from "react";

import { createCatalogueCredentialAction } from "@/app/admin/settings/integrations/actions";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/dates";

export function CatalogueCredentialForm() {
  const [state, create, pending] = useActionState(createCatalogueCredentialAction, {});
  if (state.token && state.expiresAt) {
    return (
      <div className="space-y-2 rounded-lg border p-4">
        <p role="status">Credential created. It expires {formatDateTime(state.expiresAt)}.</p>
        <label className="grid max-w-lg gap-1 text-sm">
          Copy this catalogue credential now
          <input
            readOnly
            value={state.token}
            autoComplete="off"
            spellCheck={false}
            className="min-h-11 min-w-0 rounded-md border bg-background px-3 font-mono"
          />
        </label>
        <p className="text-sm text-muted-foreground">Keep it in a protected location. It is displayed once.</p>
      </div>
    );
  }
  return (
    <form action={create} aria-busy={pending} className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-0 gap-1 text-sm">
        Cosmo company ID
        <input required name="cosmoCompanyId" maxLength={128} className="min-h-11 rounded-md border bg-background px-3" />
      </label>
      <Button disabled={pending} className="min-h-11" type="submit">{pending ? "Creating…" : "Create one-hour catalogue credential"}</Button>
      {state.message ? <p role="alert" className="basis-full text-sm text-destructive">{state.message}</p> : null}
    </form>
  );
}
