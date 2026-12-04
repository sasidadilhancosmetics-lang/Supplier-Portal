"use client";

import { useState, useTransition } from "react";

import { syncOsfBoardAction } from "@/app/staff/osf/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function OsfBoardSyncButton() {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSync = () => {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const result = await syncOsfBoardAction();
      if (!result.ok) {
        setError(result.error ?? "Unable to sync OSF board.");
        return;
      }
      setMessage(result.message ?? "Board synced.");
    });
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={handleSync}
        className={cn(
          buttonVariants({
            variant: "outline",
            className: "min-h-11 justify-center",
          }),
        )}
        aria-busy={pending}
      >
        {pending ? "Syncing…" : "Sync board"}
      </button>
      {error ? (
        <p role="alert" className="max-w-sm text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="max-w-sm text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
    </div>
  );
}
