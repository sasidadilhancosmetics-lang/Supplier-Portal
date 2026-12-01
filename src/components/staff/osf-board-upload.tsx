"use client";

import { useActionState } from "react";

import {
  importOsfXlsxAction,
  type OsfXlsxImportState,
} from "@/app/staff/osf/upload-actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function OsfBoardUpload() {
  const [state, action, pending] = useActionState(
    importOsfXlsxAction,
    {} as OsfXlsxImportState,
  );

  return (
    <form
      action={action}
      className="space-y-3 rounded-lg border border-dashed p-4"
      encType="multipart/form-data"
    >
      <div className="space-y-1">
        <h2 className="font-medium">Upload Cosmo OSF spreadsheet</h2>
        <p className="text-sm text-muted-foreground">
          Use the Cosmo OSF <code>.xlsx</code> (Main sheet). Rows with TOTAL ORDER QTY &gt; 0
          fill this board so you can filter, allocate, and send supplier requests without Cosmo Send.
        </p>
      </div>
      <label className="grid gap-1 text-sm">
        OSF file
        <input
          type="file"
          name="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          required
          disabled={pending}
          className="min-h-11 text-sm file:mr-3 file:rounded-md file:border file:bg-secondary file:px-3 file:py-2"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ className: "min-h-11" }))}
      >
        {pending ? "Importing…" : "Import to OSF board"}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">{state.error}</p>
      ) : null}
      {state.ok ? (
        <p role="status" className="text-sm text-muted-foreground">
          Imported {state.updated} reorder line{state.updated === 1 ? "" : "s"}
          {state.asOfDate ? ` · as of ${state.asOfDate}` : ""}
          {state.skippedNonPositiveQty
            ? ` · skipped ${state.skippedNonPositiveQty} with no order qty`
            : ""}
          . Filter and send requests below.
        </p>
      ) : null}
    </form>
  );
}
