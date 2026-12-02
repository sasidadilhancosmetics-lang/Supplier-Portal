"use client";

import { useActionState, useMemo, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { ActionResult } from "@/app/admin/suppliers/actions";
import { cn } from "@/lib/utils";

type DirectoryEntry = {
  cosmoSupplierId: string;
  code: string;
  name: string;
  email: string | null;
  contactNumber: string | null;
  linkedPortalSupplier: { supplierId: string; supplierName: string } | null;
};

type SupplierCosmoLinkFormProps = {
  supplierId: string;
  currentExternalId: string | null;
  currentCode: string | null;
  entries: DirectoryEntry[];
  sync: {
    lastSuccessAt: Date | string | null;
    lastItemCount: number | null;
    lastErrorCode: string | null;
  } | null;
  action: (
    prev: ActionResult | undefined,
    formData: FormData,
  ) => Promise<ActionResult>;
};

const fieldClass =
  "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function SupplierCosmoLinkForm({
  supplierId,
  currentExternalId,
  currentCode,
  entries,
  sync,
  action,
}: SupplierCosmoLinkFormProps) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [draftId, setDraftId] = useState(currentExternalId ?? "");
  const [confirming, setConfirming] = useState(false);

  const options = useMemo(() => {
    return entries.filter((entry) => {
      const linked = entry.linkedPortalSupplier;
      if (!linked) return true;
      return linked.supplierId === supplierId;
    });
  }, [entries, supplierId]);

  const selected = options.find((entry) => entry.cosmoSupplierId === draftId) ?? null;
  const unchanged = (draftId || "") === (currentExternalId ?? "");
  const needsConfirm =
    Boolean(currentExternalId || currentCode) && !unchanged;

  const syncLabel = sync?.lastSuccessAt
    ? `Directory synced ${new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(sync.lastSuccessAt))} (${sync.lastItemCount ?? 0} suppliers).`
    : "No Cosmo supplier directory yet. Push suppliers from Cosmo OS Settings → Suppliers.";

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div>
        <h2 className="text-base font-medium">Link Cosmo OS supplier</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Registered Portal suppliers and Cosmo suppliers are separate until you
          link them. Selecting a Cosmo supplier marks both as the same person
          (stores Cosmo id + code).
        </p>
        <p className="mt-2 text-xs text-muted-foreground">{syncLabel}</p>
      </div>

      {state && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="text-sm text-muted-foreground">
          Cosmo supplier link saved.
        </p>
      ) : null}

      {!confirming ? (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Cosmo supplier</span>
            <select
              className={fieldClass}
              value={draftId}
              onChange={(event) => setDraftId(event.target.value)}
              disabled={options.length === 0 && !currentExternalId}
            >
              <option value="">Not linked</option>
              {options.map((entry) => (
                <option key={entry.cosmoSupplierId} value={entry.cosmoSupplierId}>
                  {entry.code} — {entry.name}
                </option>
              ))}
            </select>
          </label>
          {selected ? (
            <p className="text-xs text-muted-foreground">
              Will store Cosmo id {selected.cosmoSupplierId} and code {selected.code}.
            </p>
          ) : currentExternalId || currentCode ? (
            <p className="text-xs text-muted-foreground">
              Currently linked
              {currentCode ? ` as ${currentCode}` : ""}
              {currentExternalId ? ` (${currentExternalId})` : ""}.
            </p>
          ) : null}
          <button
            type="button"
            disabled={pending || unchanged || (options.length === 0 && !draftId && !currentExternalId)}
            className={cn(buttonVariants({ className: "min-h-11 w-fit" }))}
            onClick={() => setConfirming(true)}
          >
            {unchanged ? "No changes" : "Save link…"}
          </button>
        </div>
      ) : (
        <form action={formAction} className="flex flex-col gap-3">
          <input type="hidden" name="supplierId" value={supplierId} />
          <input type="hidden" name="cosmoSupplierId" value={draftId} />
          <input type="hidden" name="expectedExternalId" value={currentExternalId ?? ""} />
          <input type="hidden" name="expectedCosmoSupplierCode" value={currentCode ?? ""} />
          {needsConfirm ? (
            <input type="hidden" name="confirmChange" value="true" />
          ) : null}
          <p className="text-sm" role="status">
            {!draftId
              ? "Clear the Cosmo supplier link for this registered supplier?"
              : selected
                ? `Link this registered supplier to Cosmo ${selected.code} — ${selected.name}?`
                : "Save Cosmo supplier link?"}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending}
              className={cn(
                buttonVariants({
                  variant: !draftId ? "destructive" : "default",
                  className: "min-h-11",
                }),
              )}
            >
              {pending ? "Saving…" : "Confirm"}
            </button>
            <button
              type="button"
              className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
