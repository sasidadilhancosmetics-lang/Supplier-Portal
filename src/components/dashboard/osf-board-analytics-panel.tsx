import Form from "next/form";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { OsfBoardAnalytics } from "@/lib/dashboards/osf-board-analytics";
import { DEFAULT_OSF_REORDER_THRESHOLD_PCT } from "@/lib/dashboards/osf-board-analytics";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

function BarList({
  rows,
  accentClassName = "bg-primary",
}: {
  rows: Array<{ label: string; count: number }>;
  accentClassName?: string;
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
    <ul className="space-y-3.5" aria-label="Chart">
      {rows.map((row) => {
        const width = Math.max(6, Math.round((row.count / max) * 100));
        return (
          <li key={row.label} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium text-foreground/95">{row.label}</span>
              <span className="tabular-nums text-muted-foreground">{row.count}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-white/5 ring-1 ring-white/10">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
                  accentClassName,
                )}
                style={{ width: `${width}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CoverageRing({
  below,
  above,
  thresholdPct,
}: {
  below: number;
  above: number;
  thresholdPct: string;
}) {
  const known = below + above;
  const pct = known > 0 ? Math.round((below / known) * 100) : 0;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const dash = known > 0 ? (below / known) * circumference : 0;

  return (
    <div className="relative mx-auto flex size-44 items-center justify-center sm:size-52">
      <svg viewBox="0 0 140 140" className="size-full -rotate-90" aria-hidden>
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          className="text-white/10"
        />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          className="text-primary transition-[stroke-dasharray] duration-500 motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <p className="text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl">{pct}%</p>
        <p className="mt-1 max-w-28 text-[11px] leading-snug text-muted-foreground">
          of measured SKUs below {thresholdPct}% stock/ROP
        </p>
      </div>
    </div>
  );
}

export function OsfBoardAnalyticsPanel({
  analytics,
  formAction = "/staff",
}: {
  analytics: OsfBoardAnalytics;
  formAction?: "/staff" | "/admin";
}) {
  const boardHref = `/staff/osf?coveragePct=${encodeURIComponent(analytics.thresholdPct)}`;
  const presets = ["50", "70", "100"];
  const known = analytics.belowThreshold + analytics.atOrAboveThreshold;

  return (
    <section className="space-y-6" aria-labelledby="osf-board-analytics-heading">
      <div className="relative overflow-hidden rounded-3xl border border-primary/25 bg-[radial-gradient(120%_90%_at_0%_0%,color-mix(in_srgb,#39FF14_22%,transparent),transparent_55%),linear-gradient(165deg,#0a0a0a_0%,#121212_48%,#0d1a0d_100%)] p-5 shadow-[0_0_0_1px_rgba(57,255,20,0.06)] sm:p-7">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 top-0 size-56 rounded-full bg-primary/10 blur-3xl"
        />
        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_auto] lg:items-center">
          <div className="space-y-4">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              OSF reorder pulse
            </p>
            <h2
              id="osf-board-analytics-heading"
              className="max-w-xl text-3xl font-semibold tracking-tight text-white sm:text-4xl"
            >
              {analytics.belowThreshold.toLocaleString()} SKUs need reorder attention
            </h2>
            <p className="max-w-xl text-sm leading-6 text-white/70">
              Live view of Cosmo board stock ÷ ROP. Default threshold {DEFAULT_OSF_REORDER_THRESHOLD_PCT}
              %. Change it and the charts update — the OSF board page stays as-is until you open it.
            </p>
            {analytics.sync?.lastSuccessAt ? (
              <p className="text-xs text-white/50">
                Board updated {formatDateTime(analytics.sync.lastSuccessAt)}
                {analytics.sync.lastItemCount != null
                  ? ` · ${analytics.sync.lastItemCount.toLocaleString()} lines`
                  : ""}
              </p>
            ) : (
              <p className="text-xs text-white/50" role="status">
                No Cosmo board sync yet. Send from Cosmo or upload an OSF workbook.
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Link href={boardHref} className={cn(buttonVariants({ className: "min-h-11" }))}>
                Open board ≤ {analytics.thresholdPct}%
              </Link>
              <Link
                href="/staff/osf"
                className={cn(
                  buttonVariants({
                    variant: "outline",
                    className: "min-h-11 border-white/20 bg-white/5 text-white hover:bg-white/10",
                  }),
                )}
              >
                Full OSF board
              </Link>
            </div>
          </div>
          <CoverageRing
            below={analytics.belowThreshold}
            above={analytics.atOrAboveThreshold}
            thresholdPct={analytics.thresholdPct}
          />
        </div>
      </div>

      <Form
        action={formAction}
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-sm"
      >
        <label className="grid gap-1 text-sm">
          Reorder threshold %
          <input
            name="osfThreshold"
            defaultValue={analytics.thresholdPct}
            inputMode="decimal"
            maxLength={6}
            className="min-h-11 w-28 rounded-xl border border-white/15 bg-background/80 px-3 tabular-nums"
            aria-describedby="osf-threshold-help"
          />
        </label>
        <p id="osf-threshold-help" className="sr-only">
          Stock as a percent of ROP. Items strictly below this percent count as needing reorder.
        </p>
        <button
          type="submit"
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          Update charts
        </button>
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <Link
              key={preset}
              href={`${formAction}?osfThreshold=${preset}`}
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

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Board SKUs", value: analytics.totalItems.toLocaleString() },
          {
            label: `Below ${analytics.thresholdPct}%`,
            value: analytics.belowThreshold.toLocaleString(),
            hint: known ? `${Math.round((analytics.belowThreshold / known) * 100)}% of measured` : "Known stock ÷ ROP",
            emphasize: true,
          },
          {
            label: `At / above ${analytics.thresholdPct}%`,
            value: analytics.atOrAboveThreshold.toLocaleString(),
          },
          {
            label: "Reorder qty (below)",
            value: analytics.belowReorderQtySum,
            hint: "Sum of Cosmo reorder qty",
          },
        ].map((chip) => (
          <div
            key={chip.label}
            className={cn(
              "rounded-2xl border p-4",
              chip.emphasize
                ? "border-primary/40 bg-primary/10"
                : "border-white/10 bg-white/[0.03]",
            )}
          >
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{chip.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{chip.value}</p>
            {chip.hint ? <p className="mt-1 text-xs text-muted-foreground">{chip.hint}</p> : null}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-5">
          <h3 className="mb-4 text-sm font-semibold tracking-wide">Coverage mix</h3>
          <BarList rows={analytics.coverageBuckets} accentClassName="bg-primary" />
          <p className="mt-4 text-xs text-muted-foreground">
            Missing stock {analytics.missingStock.toLocaleString()} · Zero ROP{" "}
            {analytics.zeroRop.toLocaleString()} · Unknown coverage{" "}
            {analytics.unknownCoverage.toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-5">
          <h3 className="mb-4 text-sm font-semibold tracking-wide">
            Below {analytics.thresholdPct}% by priority
          </h3>
          <BarList
            rows={analytics.priorityBelow}
            accentClassName="bg-[color-mix(in_srgb,#39FF14_70%,white)]"
          />
        </div>
        <div className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-5 lg:col-span-2">
          <h3 className="mb-4 text-sm font-semibold tracking-wide">
            Below {analytics.thresholdPct}% by brand
          </h3>
          <BarList
            rows={analytics.brandBelow}
            accentClassName="bg-[color-mix(in_srgb,#39FF14_45%,#ffffff)]"
          />
        </div>
      </div>
    </section>
  );
}
