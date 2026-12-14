import "server-only";

import type { StaffPermissionCode } from "@/lib/auth/staff-permission-codes";

import { requireAdmin, requireStaffAreaPage, requireSupplier } from "@/lib/auth/guards";
import { loadStaffPermissionCodes } from "@/lib/auth/permissions";
import { formatCalendarDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getOsfBoardAnalytics } from "@/lib/dashboards/osf-board-analytics";
import { loadSupplierResponseAlerts } from "@/lib/dashboards/supplier-responses";
import {
  mapSupplierRecentOrderRows,
} from "@/lib/dashboards/supplier-recent-orders";
import { listPurchaseOrdersForSupplier } from "@/lib/orders/queries";
import { withServerTiming } from "@/lib/perf/server-timing";
import { loadSupplierActionRequired } from "@/lib/supplier/action-required";

const RECENT_LIMIT = 5;
const NEAR_DEADLINE_DAYS = 3;

function nearDeadlineCutoff() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + NEAR_DEADLINE_DAYS);
  return d;
}

export type DashboardAlert = {
  id: string;
  tone: "warning" | "info";
  title: string;
  detail: string;
  href?: string;
};

export type DashboardStat = {
  id: string;
  label: string;
  value: number | string;
  href?: string;
  hint?: string;
};

export type DashboardRecentRow = {
  id: string;
  title: string;
  meta: string;
  href: string;
};

/** ADMIN company overview — session company only. Home UI uses alerts + OSF analytics. */
export async function getAdminDashboard(rawQuery?: {
  osfThreshold?: string | string[];
}) {
  return withServerTiming("getAdminDashboard", async () => {
    const user = await requireAdmin();
    const companyId = user.companyId;
    const osfThresholdRaw = Array.isArray(rawQuery?.osfThreshold)
      ? rawQuery.osfThreshold[0]
      : rawQuery?.osfThreshold;

    const [
      pendingReviewSuppliers,
      submittedDeliveries,
      osfBoardAnalytics,
      supplierAlerts,
      orderStatusCounts,
    ] = await Promise.all([
      prisma.supplier.count({
        where: { companyId, status: "PENDING_REVIEW" },
      }),
      prisma.delivery.count({
        where: { companyId, status: { in: ["SUBMITTED", "SCHEDULED"] } },
      }),
      getOsfBoardAnalytics(companyId, osfThresholdRaw),
      loadSupplierResponseAlerts(companyId),
      prisma.purchaseOrder.groupBy({
        by: ["status"],
        where: { companyId },
        _count: { _all: true },
      }),
    ]);

    const openRequests = supplierAlerts.summary.awaitingResponses;

    const alerts: DashboardAlert[] = [];
    if (pendingReviewSuppliers > 0) {
      alerts.push({
        id: "pending-suppliers",
        tone: "warning",
        title: "Suppliers awaiting activation",
        detail: `${pendingReviewSuppliers} registration${pendingReviewSuppliers === 1 ? "" : "s"} pending review.`,
        href: "/admin/suppliers?status=PENDING_REVIEW",
      });
    }
    if (openRequests > 0) {
      alerts.push({
        id: "open-requests",
        tone: "info",
        title: "Awaiting supplier responses",
        detail: `${openRequests} request${openRequests === 1 ? "" : "s"} still waiting on supplier response.`,
        href: "/staff/requests",
      });
    }
    if (supplierAlerts.summary.responsesReceived > 0) {
      alerts.push({
        id: "responses-received",
        tone: "info",
        title: "Supplier responses received",
        detail: `${supplierAlerts.summary.responsesReceived} fully responded request${supplierAlerts.summary.responsesReceived === 1 ? "" : "s"} — review prices or allocate.`,
        href: "/staff/requests?status=RESPONDED",
      });
    }
    if (supplierAlerts.priceActionCounts.confirmedForReview > 0) {
      const itemCount = supplierAlerts.priceActionCounts.confirmedForReview;
      const readyItems = supplierAlerts.priceActionCounts.readyForAllocation;
      const readyRequests = supplierAlerts.summary.readyForAllocation;
      alerts.push({
        id: "confirmed-prices",
        tone: "warning",
        title: "Supplier-confirmed prices need review",
        detail: `${itemCount} offer${itemCount === 1 ? "" : "s"} with uncovered plan · ${readyItems} item${readyItems === 1 ? "" : "s"} ready · ${readyRequests} request${readyRequests === 1 ? "" : "s"} ready for allocation.`,
        href: "/staff/requests?status=RESPONDED",
      });
    }
    if (supplierAlerts.priceActionCounts.revisedAwaitingDecision > 0) {
      alerts.push({
        id: "revised-prices",
        tone: "warning",
        title: "Revised supplier prices await decision",
        detail: `${supplierAlerts.priceActionCounts.revisedAwaitingDecision} revised offer${supplierAlerts.priceActionCounts.revisedAwaitingDecision === 1 ? "" : "s"} need staff review.`,
        href: "/staff/requests?status=RESPONDED",
      });
    }
    if (submittedDeliveries > 0) {
      alerts.push({
        id: "deliveries",
        tone: "warning",
        title: "Deliveries awaiting verification",
        detail: `${submittedDeliveries} submitted delivery${submittedDeliveries === 1 ? "" : "ies"} need verification.`,
        href: "/staff/deliveries",
      });
    }

    const orderCount = (status: string) =>
      orderStatusCounts.find((row) => row.status === status)?._count._all ?? 0;
    const orderStage = (status: string, label: string): DashboardStat => ({
      id: status,
      label,
      value: orderCount(status),
      href: `/staff/orders?status=${status}`,
    });
    const pipeline: DashboardStat[] = [
      { id: "requested", label: "Requested", value: openRequests, href: "/staff/requests" },
      orderStage("AWAITING_CONFIRMATION", "Awaiting acceptance"),
      orderStage("CONFIRMED", "Accepted"),
      { id: "scheduled", label: "Delivery scheduled", value: submittedDeliveries, href: "/staff/deliveries" },
      orderStage("PARTIALLY_DELIVERED", "Partially delivered"),
      orderStage("DELIVERED", "Delivered"),
    ];

    return {
      alerts,
      pipeline,
      osfBoardAnalytics,
    };
  });
}

/** STAFF / ADMIN staff-area dashboard. Home UI uses alerts + OSF analytics. */
export async function getStaffDashboard(rawQuery?: {
  osfThreshold?: string | string[];
}) {
  return withServerTiming("getStaffDashboard", async () => {
    const user = await requireStaffAreaPage();
    const companyId = user.companyId;
    const isAdmin = user.role === "ADMIN";
    const staffCodes = isAdmin
      ? null
      : await loadStaffPermissionCodes(user.id);
    const has = (code: StaffPermissionCode) =>
      isAdmin || Boolean(staffCodes?.has(code));

    const canRequests = has("SEND_SUPPLIER_REQUEST");
    const canDeliveries = has("VERIFY_DELIVERY");
    const osfThresholdRaw = Array.isArray(rawQuery?.osfThreshold)
      ? rawQuery.osfThreshold[0]
      : rawQuery?.osfThreshold;

    const deadline = nearDeadlineCutoff();
    const now = new Date();

    const [
      nearDeadlineRequests,
      submittedDeliveries,
      osfBoardAnalytics,
      supplierAlerts,
    ] = await Promise.all([
      canRequests
        ? prisma.supplierRequest.count({
            where: {
              companyId,
              status: { in: ["NEW", "PARTIALLY_RESPONDED"] },
              responseDeadline: { not: null, lte: deadline, gt: now },
            },
          })
        : Promise.resolve(0),
      canDeliveries
        ? prisma.delivery.count({
            where: { companyId, status: { in: ["SUBMITTED", "SCHEDULED"] } },
          })
        : Promise.resolve(0),
      canRequests
        ? getOsfBoardAnalytics(companyId, osfThresholdRaw)
        : Promise.resolve(null),
      canRequests
        ? loadSupplierResponseAlerts(companyId)
        : Promise.resolve({
            summary: {
              awaitingResponses: 0,
              responsesReceived: 0,
              needingPriceReview: 0,
              readyForAllocation: 0,
            },
            priceActionCounts: {
              confirmedForReview: 0,
              revisedAwaitingDecision: 0,
              readyForAllocation: 0,
            },
          }),
    ]);

    const alerts: DashboardAlert[] = [];
    if (nearDeadlineRequests > 0) {
      alerts.push({
        id: "deadline",
        tone: "warning",
        title: "Responses due soon",
        detail: `${nearDeadlineRequests} open request${nearDeadlineRequests === 1 ? "" : "s"} with deadline in the next ${NEAR_DEADLINE_DAYS} days.`,
        href: "/staff/requests",
      });
    }
    if (submittedDeliveries > 0) {
      alerts.push({
        id: "deliveries",
        tone: "warning",
        title: "Deliveries awaiting verification",
        detail: `${submittedDeliveries} submitted delivery${submittedDeliveries === 1 ? "" : "ies"} need verification.`,
        href: "/staff/deliveries",
      });
    }
    if (supplierAlerts.priceActionCounts.confirmedForReview > 0) {
      const itemCount = supplierAlerts.priceActionCounts.confirmedForReview;
      const readyItems = supplierAlerts.priceActionCounts.readyForAllocation;
      const readyRequests = supplierAlerts.summary.readyForAllocation;
      alerts.push({
        id: "confirmed-prices",
        tone: "warning",
        title: "Supplier-confirmed prices need review",
        detail: `${itemCount} offer${itemCount === 1 ? "" : "s"} with uncovered plan · ${readyItems} item${readyItems === 1 ? "" : "s"} ready · ${readyRequests} request${readyRequests === 1 ? "" : "s"} ready for allocation.`,
        href: "/staff/requests?status=RESPONDED",
      });
    }
    if (supplierAlerts.priceActionCounts.revisedAwaitingDecision > 0) {
      alerts.push({
        id: "revised-prices",
        tone: "warning",
        title: "Revised supplier prices await decision",
        detail: `${supplierAlerts.priceActionCounts.revisedAwaitingDecision} revised offer${supplierAlerts.priceActionCounts.revisedAwaitingDecision === 1 ? "" : "s"} need review.`,
        href: "/staff/requests?status=RESPONDED",
      });
    }

    return {
      alerts,
      canRequests,
      osfBoardAnalytics,
    };
  });
}

/** SUPPLIER dashboard — session supplier only. */
export async function getSupplierDashboard() {
  return withServerTiming("getSupplierDashboard", async () => {
  const user = await requireSupplier();
  const companyId = user.companyId;
  const supplierId = user.supplierId!;
  const now = new Date();
  const startOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  const [scheduledUpcoming, recentOrderList, actionRequired] = await Promise.all([
    prisma.delivery.findMany({
      where: {
        companyId,
        supplierId,
        status: "SCHEDULED",
        plannedDeliveryAt: { not: null, gte: startOfToday },
      },
      orderBy: { plannedDeliveryAt: "asc" },
      take: RECENT_LIMIT,
      include: {
        purchaseOrder: { select: { id: true, orderNumber: true } },
        items: {
          select: { quantityDelivered: true },
        },
      },
    }),
    // Same supplier/company scope + status set as /supplier/orders (includes DELIVERED).
    listPurchaseOrdersForSupplier({ page: 1 }),
    loadSupplierActionRequired(),
  ]);

  const upcomingDeliveries: DashboardRecentRow[] = scheduledUpcoming.map(
    (d) => {
      const qty = d.items.reduce(
        (sum, item) => sum + Number(item.quantityDelivered),
        0,
      );
      return {
        id: d.id,
        title: d.purchaseOrder.orderNumber ?? d.purchaseOrder.id,
        meta: `Planned ${formatCalendarDate(d.plannedDeliveryAt)}${
          qty > 0 ? ` · qty ${qty}` : ""
        }`,
        href: `/supplier/orders/${d.purchaseOrder.id}/deliver`,
      };
    },
  );

  const recentOrderRows = mapSupplierRecentOrderRows(
    recentOrderList.items.slice(0, RECENT_LIMIT).map((po) => ({
      id: po.id,
      orderNumber: po.orderNumber,
      status: po.status,
      itemCount: po.itemCount,
      createdAt: po.createdAt,
    })),
  );

  return {
    upcomingDeliveries,
    recentOrders: recentOrderRows,
    actionRequired,
  };
  });
}
