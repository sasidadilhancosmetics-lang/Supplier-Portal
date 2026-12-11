"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { syncOsfBoardAction } from "@/app/staff/osf/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const POLL_MS = 15_000;
/** A full OSF send has taken about 7 minutes. */
const WAIT_MS = 10 * 60_000;

export function OsfBoardSyncButton({ lastSyncedAt }: { lastSyncedAt: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Set while waiting for Cosmo: the board's timestamp when the sync started. */
  const [waiting, setWaiting] = useState<{ since: string | null } | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  const arrived = waiting !== null && lastSyncedAt !== waiting.since;
  const busy = pending || (waiting !== null && !timedOut);

  useEffect(() => {
    if (!waiting) return;
    const poll = setInterval(() => router.refresh(), POLL_MS);
    const stop = setTimeout(() => {
      clearInterval(poll);
      setTimedOut(true);
    }, WAIT_MS);
    return () => {
      clearInterval(poll);
      clearTimeout(stop);
    };
  }, [waiting, router]);

  const handleSync = () => {
    setMessage(null);
    setError(null);
    setWaiting(null);
    setTimedOut(false);
    startTransition(async () => {
      const result = await syncOsfBoardAction();
      if (!result.ok) {
        setError(result.error ?? "Unable to sync OSF board.");
        return;
      }
      if (result.started) {
        setWaiting({ since: lastSyncedAt });
        return;
      }
      setMessage(result.message ?? "Board synced.");
    });
  };

  let status = message;
  if (waiting) {
    if (arrived) {
      status = timedOut ? "Board synced." : "New figures are arriving. Cards update as they land.";
    } else {
      status = timedOut
        ? "No new data from Cosmo OS yet. Try again, or check Cosmo OS."
        : "Cosmo OS is reading ERP stock. This can take a few minutes.";
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={handleSync}
        className={cn(
          buttonVariants({
            variant: "outline",
            className: "min-h-11 justify-center",
          }),
        )}
        aria-busy={busy}
      >
        {busy ? "Syncing…" : "Sync board"}
      </button>
      {error ? (
        <p role="alert" className="max-w-sm text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {status ? (
        <p role="status" className="max-w-sm text-sm text-muted-foreground">
          {status}
        </p>
      ) : null}
    </div>
  );
}
