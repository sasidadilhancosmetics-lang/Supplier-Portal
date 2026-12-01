"use client";

import { useActionState } from "react";

import { createDurableCredentialAction, type DurableCredentialState } from "@/app/admin/settings/integrations/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * One Cosmo OS connection for Portal.
 * Creates the OSF_REQUIREMENTS token Cosmo Send expects (also fills the OSF board).
 */
export function DurableCredentialForm() {
  const [state, action, pending] = useActionState(
    createDurableCredentialAction,
    {} as DurableCredentialState,
  );

  return (
    <form action={action} className="space-y-3 rounded-lg border border-dashed p-4">
      <div className="space-y-1">
        <h3 className="font-medium">Connect Cosmo OS</h3>
        <p className="text-sm text-muted-foreground">
          One connection for Cosmo → this Portal. Put the token in Cosmo as{" "}
          <code>SUPPLIER_PORTAL_INTEGRATION_TOKEN</code>. Cosmo Send fills Draft imports and the OSF board.
          You do not pick a Cosmo company here.
        </p>
        <p className="text-sm text-muted-foreground">
          Until Cosmo env is available, Staff can also upload the OSF <code>.xlsx</code> on the OSF board.
        </p>
      </div>
      <input type="hidden" name="purpose" value="OSF_REQUIREMENTS" />
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ className: "min-h-11" }))}
      >
        {pending ? "Connecting…" : "Create Cosmo connection token"}
      </button>
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      {state.token ? (
        <div className="space-y-1" role="status">
          <p className="text-sm font-medium">Copy this token now. It is shown once.</p>
          <p className="text-sm text-muted-foreground">
            Set it on Cosmo as <code>SUPPLIER_PORTAL_INTEGRATION_TOKEN</code>, then redeploy Cosmo and use Send to Supplier Portal.
          </p>
          <code className="block break-all rounded-md bg-muted p-3 text-xs">{state.token}</code>
        </div>
      ) : null}
    </form>
  );
}
