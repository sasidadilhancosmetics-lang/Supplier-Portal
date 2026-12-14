import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { DashboardAlerts } from "@/components/dashboard/dashboard-sections";
import { ProductSearch } from "@/components/dashboard/product-search";
import { OsfBoardAnalyticsPanel } from "@/components/dashboard/osf-board-analytics-panel";
import { getAdminDashboard } from "@/lib/dashboards/queries";
import { getPortalArea } from "@/lib/portal-areas";

const area = getPortalArea("/admin");

export const metadata: Metadata = {
  title: "Admin dashboard",
  description: area.purpose,
};

export const instant = false;

async function AdminDashboardBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const data = await getAdminDashboard(params);

  return (
    <>
      <ProductSearch action="/admin" query={params.q} />
      <section aria-labelledby="pipeline-heading" className="space-y-3">
        <h2 id="pipeline-heading" className="text-lg font-medium">Order pipeline</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {data.pipeline.map((stage) => (
            <li key={stage.id}>
              <Link
                href={stage.href!}
                prefetch={false}
                className="block h-full rounded-lg border border-border bg-card px-4 py-3 hover:border-primary/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                <span className="block text-xs text-muted-foreground">{stage.label}</span>
                <span className="block text-2xl font-semibold tabular-nums">{stage.value}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {data.alerts.length ? (
        <section className="space-y-2" aria-label="Alerts">
          <DashboardAlerts alerts={data.alerts} />
        </section>
      ) : null}
      <OsfBoardAnalyticsPanel analytics={data.osfBoardAnalytics} formAction="/admin" />
    </>
  );
}

export default function AdminHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex max-w-3xl flex-col gap-1.5 sm:gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Dashboard</h1>
        <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          Order pipeline and OSF reorder analysis for your company. Supplier approvals and purchasing tools stay in the
          sidebar — the board page is unchanged.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading dashboard…</p>}>
        <AdminDashboardBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
