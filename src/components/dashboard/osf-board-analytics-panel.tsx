import Form from "next/form";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { OsfBoardAnalytics } from "@/lib/dashboards/osf-board-analytics";
import { DEFAULT_OSF_REORDER_THRESHOLD_PCT } from "@/lib/dashboards/osf-board-analytics";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

function BarList({
  rows,
  accent = "bg-primary",
}: {
  rows: Array<{ label: string; count: number }>;
  accent?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  if (!rows.length) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        No rows for this threshold.
      </p>
    );
  }
  return (
    <ul className="space-y-3" aria-label="Chart">
      {rows.map((row) => {
        const width = Math.max(4, Math.round((row.count / max) * 100));
        return (
          <li key={row.label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{row.label}</span>
              <span className="tabular-nums text-muted-foreground">{row.count}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none", accent)}
                style={{ width: `${width}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function StatChip({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-[linear-gradient(160deg,color-mix(in_srgb,var(--background)_88%,white),color-mix(in_srgb,var(--secondary)_12%,transparent))] p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function OsfBoardAnalyticsPanel({
  analytics,
}: {
  analytics: OsfBoardAnalytics;
}) {
  const boardHref = `/staff/osf?coveragePct=${encodeURIComponent(analytics.thresholdPct)}`;
  const presets = ["50", "70", "100"];

  return (
    <section className="space-y-5" aria-labelledby="osf-board-analytics-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h2 id="osf-board-analytics-heading" className="text-xl font-semibold tracking-tight">
            Reorder coverage
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Charts use OSF board stock ÷ ROP. Default threshold is {DEFAULT_OSF_REORDER_THRESHOLD_PCT}
            %. Change it to refresh counts — the OSF board page is unchanged until you open it.
          </p>
          {analytics.sync?.lastSuccessAt ? (
            <p className="text-xs text-muted-foreground">
              Board updated {formatDateTime(analytics.sync.lastSuccessAt)}
              {analytics.sync.lastItemCount != null
                ? ` · ${analytics.sync.lastItemCount} lines`
                : ""}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground" role="status">
              No Cosmo board sync yet. Send from Cosmo or upload an OSF workbook.
            </p>
          )}
        </div>
        <Link
          href={boardHref}
          className={cn(buttonVariants({ className: "min-h-11" }))}
        >
          Open board ≤ {analytics.thresholdPct}%
        </Link>
      </div>

      <Form
        action="/staff"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border/80 bg-card/40 p-4"
      >
        <label className="grid gap-1 text-sm">
          Reorder threshold %
          <input
            name="osfThreshold"
            defaultValue={analytics.thresholdPct}
            inputMode="decimal"
            maxLength={6}
            className="min-h-11 w-28 rounded-md border bg-background px-3 tabular-nums"
            aria-describedby="osf-threshold-help"
          />
        </label>
        <p id="osf-threshold-help" className="sr-only">
          Stock as a percent of ROP. Items strictly below this percent count as needing reorder.
        </p>
        <button type="submit" className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}>
          Update charts
        </button>
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <Link
              key={preset}
              href={`/staff?osfThreshold=${preset}`}
              className={cn(
                buttonVariants({
                  variant: analytics.thresholdPct === preset ? "default" : "ghost",
                  className: "min-h-11",
                }),
              )}
            >
              {preset}%
            </Link>
          ))}
        </div>
      </Form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatChip label="Board SKUs" value={analytics.totalItems} />
        <StatChip
          label={`Below ${analytics.thresholdPct}%`}
          value={analytics.belowThreshold}
          hint="Known stock ÷ ROP"
        />
        <StatChip
          label={`At / above ${analytics.thresholdPct}%`}
          value={analytics.atOrAboveThreshold}
        />
        <StatChip
          label="Reorder qty (below)"
          value={analytics.belowReorderQtySum}
          hint="Sum of Cosmo reorder qty"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border/80 p-4">
          <h3 className="mb-4 text-sm font-semibold">Coverage mix</h3>
          <BarList rows={analytics.coverageBuckets} accent="bg-[color-mix(in_srgb,var(--primary)_80%,white)]" />
          <p className="mt-3 text-xs text-muted-foreground">
            Missing stock {analytics.missingStock} · Zero ROP {analytics.zeroRop} · Unknown coverage{" "}
            {analytics.unknownCoverage}
          </p>
        </div>
        <div className="rounded-xl border border-border/80 p-4">
          <h3 className="mb-4 text-sm font-semibold">
            Below {analytics.thresholdPct}% by priority
          </h3>
          <BarList rows={analytics.priorityBelow} />
        </div>
        <div className="rounded-xl border border-border/80 p-4 lg:col-span-2">
          <h3 className="mb-4 text-sm font-semibold">
            Below {analytics.thresholdPct}% by brand
          </h3>
          <BarList rows={analytics.brandBelow} accent="bg-foreground/80" />
        </div>
      </div>
    </section>
  );
}
