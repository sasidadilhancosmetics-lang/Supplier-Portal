import type { Metadata } from "next";
import { Suspense } from "react";

import { DashboardAlerts } from "@/components/dashboard/dashboard-sections";
import { ProductSearch } from "@/components/dashboard/product-search";
import { OsfBoardAnalyticsPanel } from "@/components/dashboard/osf-board-analytics-panel";
import { getStaffDashboard } from "@/lib/dashboards/queries";
import { getPortalArea } from "@/lib/portal-areas";

const area = getPortalArea("/staff");

export const metadata: Metadata = {
  title: "Staff dashboard",
  description: area.purpose,
};

export const instant = false;

async function StaffDashboardBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const data = await getStaffDashboard(params);

  if (!data.osfBoardAnalytics) {
    return (
      <>
      <ProductSearch action="/staff" query={params.q} />
      <p className="text-sm text-muted-foreground" role="status">
        OSF board analysis needs the Send supplier request permission. Use the sidebar for other
        staff tools.
      </p>
      </>
    );
  }

  return (
    <>
      <ProductSearch action="/staff" query={params.q} />
      {data.alerts.length ? (
        <section className="space-y-2" aria-label="Alerts">
          <DashboardAlerts alerts={data.alerts} />
        </section>
      ) : null}
      <OsfBoardAnalyticsPanel analytics={data.osfBoardAnalytics} formAction="/staff" />
    </>
  );
}

export default function StaffHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex max-w-3xl flex-col gap-1.5 sm:gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Dashboard</h1>
        <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          Analyze the OSF board by reorder threshold. The board page itself stays for filtering and
          sending supplier requests.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading dashboard…</p>}>
        <StaffDashboardBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
