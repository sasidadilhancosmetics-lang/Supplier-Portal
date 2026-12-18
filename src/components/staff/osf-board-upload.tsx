"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type UploadResult = {
  ok?: boolean;
  error?: string;
  updated?: number;
  skippedNonPositiveQty?: number;
  asOfDate?: string | null;
};

/**
 * Uploads via /api/staff/osf/upload (Node) — does not import server actions or the xlsx parser.
 */
export function OsfBoardUpload() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(null);
    setResult(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/staff/osf/upload", {
          method: "POST",
          body: data,
        });
        const json = (await response.json().catch(() => null)) as UploadResult | null;
        if (!response.ok || !json?.ok) {
          setError(json?.error ?? `Upload failed (${response.status}).`);
          return;
        }
        setResult(json);
        form.reset();
        router.push("/staff/osf");
        router.refresh();
      } catch {
        setError("Unable to reach the upload endpoint.");
      }
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-lg border border-dashed p-4"
    >
      <div className="space-y-1">
        <h2 className="font-medium">Upload Cosmo OSF spreadsheet</h2>
        <p className="text-sm text-muted-foreground">
          Use the Cosmo OSF <code>.xlsx</code> (Main sheet). Rows with TOTAL ORDER QTY &gt; 0
          fill the OSF board so purchasing can filter, allocate, and send supplier requests without Cosmo Send.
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
      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : null}
      {result?.ok ? (
        <p role="status" className="text-sm text-muted-foreground">
          Imported {result.updated} reorder line{result.updated === 1 ? "" : "s"}
          {result.asOfDate ? ` · as of ${result.asOfDate}` : ""}
          {result.skippedNonPositiveQty
            ? ` · skipped ${result.skippedNonPositiveQty} with no order qty`
            : ""}
          . Opening the OSF board…
        </p>
      ) : null}
    </form>
  );
}
