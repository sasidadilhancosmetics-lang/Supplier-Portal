import { loadProtectedPage } from "@/lib/auth/page";
import type { Metadata } from "next";

import {
  DashboardHeader,
  DashboardRecentList,
  DashboardSection,
  DashboardStats,
} from "@/components/dashboard/dashboard-sections";
import { ActionRequiredPanel } from "@/components/supplier/action-required-panel";
import { SupplierWorkflowCards } from "@/components/supplier/workflow-cards";
import { getSupplierDashboard } from "@/lib/dashboards/queries";
import { getPortalArea } from "@/lib/portal-areas";

const area = getPortalArea("/supplier");

export const metadata: Metadata = {
  title: "Supplier dashboard",
  description: area.purpose,
};

export const instant = false;

export default async function SupplierHomePage() {
  const data = await loadProtectedPage(() => getSupplierDashboard());
  const attentionCount = data.actionRequired.counts.actionRequired;
  const hasUpcoming = data.upcomingDeliveries.length > 0;
  const hasRecentOrders = data.recentOrders.length > 0;
  const summaryStats = data.stats.filter((stat) => Number(stat.value) > 0);

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <DashboardHeader
        title="Dashboard"
        description="Follow the cards in order. Reply to company requests, send new items, then finish accepted orders."
      />

      <SupplierWorkflowCards cards={[...data.workflowCards]} />

      {attentionCount > 0 ? (
        <DashboardSection title="Needs your attention">
          <ActionRequiredPanel
            pendingCounters={data.actionRequired.pendingCounters}
            pendingAvailability={data.actionRequired.pendingAvailability}
            pendingOrdersToConfirm={data.actionRequired.pendingOrdersToConfirm}
            ordersNeedingSchedule={data.actionRequired.ordersNeedingSchedule}
            approachingSchedules={data.actionRequired.approachingSchedules}
          />
        </DashboardSection>
      ) : (
        <div
          className="rounded-xl border border-border px-4 py-5"
          role="status"
        >
          <p className="font-medium">You&apos;re all caught up</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Nothing urgent right now. Use the cards above when you need the next
            step.
          </p>
        </div>
      )}

      {hasUpcoming ? (
        <DashboardRecentList
          title="Upcoming deliveries"
          empty="No upcoming planned deliveries."
          rows={data.upcomingDeliveries}
          viewAllHref="/supplier/deliveries"
        />
      ) : null}

      {hasRecentOrders ? (
        <DashboardRecentList
          title="Recent orders"
          empty="No purchase orders yet."
          rows={data.recentOrders}
          viewAllHref="/supplier/orders"
        />
      ) : null}

      {summaryStats.length > 0 ? (
        <DashboardSection title="Summary">
          <DashboardStats stats={summaryStats} density="compact" />
        </DashboardSection>
      ) : null}
    </div>
  );
}
