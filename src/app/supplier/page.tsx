import { loadProtectedPage } from "@/lib/auth/page";
import type { Metadata } from "next";
import Link from "next/link";

import {
  DashboardHeader,
  DashboardRecentList,
  DashboardSection,
} from "@/components/dashboard/dashboard-sections";
import { ActionRequiredPanel } from "@/components/supplier/action-required-panel";
import { buttonVariants } from "@/components/ui/button";
import { getSupplierDashboard } from "@/lib/dashboards/queries";
import { getPortalArea } from "@/lib/portal-areas";

const area = getPortalArea("/supplier");

export const metadata: Metadata = {
  title: "Supplier dashboard",
  description: area.purpose,
};

export const instant = false;

const TABS = [
  { id: "all", label: "All", href: "/supplier" },
  { id: "requests", label: "Requests", href: "/supplier?show=requests" },
  { id: "orders", label: "Orders", href: "/supplier?show=orders" },
];

export default async function SupplierHomePage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const { show } = await searchParams;
  const tab = TABS.find((row) => row.id === show)?.id ?? "all";
  const showRequests = tab !== "orders";
  const showOrders = tab !== "requests";
  const data = await loadProtectedPage(() => getSupplierDashboard());
  const { actionRequired } = data;
  // Deliveries still ahead are listed under "Upcoming deliveries"; only late ones need action.
  const overdue = actionRequired.approachingSchedules.filter((row) => row.isOverdue);

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <DashboardHeader title="Dashboard" description="What needs your reply, and what is coming up." />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex gap-2" aria-label="Show">
          {TABS.map((row) => (
            <Link
              key={row.id}
              href={row.href}
              aria-current={row.id === tab ? "page" : undefined}
              className={buttonVariants({ variant: row.id === tab ? "default" : "outline", className: "min-h-11" })}
            >
              {row.label}
            </Link>
          ))}
        </nav>
        <Link href="/supplier/offers/new" className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
          Send new item
        </Link>
      </div>

      <DashboardSection title="Needs your attention">
        <ActionRequiredPanel
          pendingCounters={showRequests ? actionRequired.pendingCounters : []}
          pendingAvailability={showRequests ? actionRequired.pendingAvailability : []}
          pendingOrdersToConfirm={showOrders ? actionRequired.pendingOrdersToConfirm : []}
          ordersNeedingSchedule={showOrders ? actionRequired.ordersNeedingSchedule : []}
          approachingSchedules={showOrders ? overdue : []}
        />
      </DashboardSection>

      {showOrders && data.upcomingDeliveries.length ? (
        <DashboardRecentList
          title="Upcoming deliveries"
          empty="No upcoming planned deliveries."
          rows={data.upcomingDeliveries}
          viewAllHref="/supplier/deliveries"
        />
      ) : null}

      {showOrders && data.recentOrders.length ? (
        <DashboardRecentList
          title="Recent orders"
          empty="No purchase orders yet."
          rows={data.recentOrders}
          viewAllHref="/supplier/orders"
        />
      ) : null}

      {tab === "requests" ? (
        <Link href="/supplier/requests?status=ALL" className="inline-flex min-h-11 items-center underline">
          View all requests
        </Link>
      ) : null}
    </div>
  );
}
