import "server-only";

import type { StaffPermissionCode } from "@/generated/prisma/client";

import { requireAdmin, requireStaffAreaPage, requireSupplier } from "@/lib/auth/guards";
import { loadStaffPermissionCodes } from "@/lib/auth/permissions";
import { formatCalendarDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getOsfBoardAnalytics } from "@/lib/dashboards/osf-board-analytics";
import { loadSupplierResponseAlerts } from "@/lib/dashboards/supplier-responses";
import {
  buildSupplierAvailabilityOrderStats,
  mapSupplierRecentOrderRows,
} from "@/lib/dashboards/supplier-recent-orders";
import { listPurchaseOrdersForSupplier } from "@/lib/orders/queries";
import { countUnreadNotificationsForUser } from "@/lib/notifications";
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

export type DashboardQuickAction = {
  id: string;
  label: string;
  href: string;
  primary?: boolean;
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
      osfNeedsReview,
      osfReadyToConfirm,
      submittedDeliveries,
      osfBoardAnalytics,
      supplierAlerts,
    ] = await Promise.all([
      prisma.supplier.count({
        where: { companyId, status: "PENDING_REVIEW" },
      }),
      prisma.osfImport.count({
        where: {
          companyId,
          status: { in: ["NEEDS_REVIEW", "RECEIVED", "PROCESSED"] },
        },
      }),
      prisma.osfImport.count({
        where: { companyId, status: "READY_TO_CONFIRM" },
      }),
      prisma.delivery.count({
        where: { companyId, status: { in: ["SUBMITTED", "SCHEDULED"] } },
      }),
      getOsfBoardAnalytics(companyId, osfThresholdRaw),
      loadSupplierResponseAlerts(companyId),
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
    if (osfNeedsReview + osfReadyToConfirm > 0) {
      alerts.push({
        id: "osf-imports",
        tone: "warning",
        title: "OSF imports need attention",
        detail: `${osfNeedsReview} in review · ${osfReadyToConfirm} ready to confirm.`,
        href: "/staff/osf-imports",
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

    return {
      alerts,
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
    const canRequirements =
      has("MANAGE_REQUIREMENTS") || has("CONFIRM_REQUIREMENT") || canRequests;
    const osfThresholdRaw = Array.isArray(rawQuery?.osfThreshold)
      ? rawQuery.osfThreshold[0]
      : rawQuery?.osfThreshold;

    const deadline = nearDeadlineCutoff();
    const now = new Date();

    const [
      osfNeedsAttention,
      nearDeadlineRequests,
      submittedDeliveries,
      osfBoardAnalytics,
      supplierAlerts,
    ] = await Promise.all([
      canRequirements
        ? prisma.osfImport.count({
            where: {
              companyId,
              status: {
                in: [
                  "NEEDS_REVIEW",
                  "RECEIVED",
                  "PROCESSED",
                  "READY_TO_CONFIRM",
                ],
              },
            },
          })
        : Promise.resolve(0),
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
    if (osfNeedsAttention > 0) {
      alerts.push({
        id: "osf",
        tone: "warning",
        title: "OSF imports need review",
        detail: `${osfNeedsAttention} import${osfNeedsAttention === 1 ? "" : "s"} not confirmed yet.`,
        href: "/staff/osf-imports",
      });
    }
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

  const [
    openRequests,
    responded,
    ordersAwaitingConfirm,
    confirmedOrders,
    waitingOffers,
    acceptedOffers,
    scheduledUpcoming,
    recentOrderList,
    unreadNotifications,
    actionRequired,
  ] = await Promise.all([
    prisma.supplierRequest.count({
      where: {
        companyId,
        supplierId,
        status: { in: ["NEW", "PARTIALLY_RESPONDED"] },
      },
    }),
    prisma.supplierRequest.count({
      where: { companyId, supplierId, status: "RESPONDED" },
    }),
    // Actionable only — SENT. Delivered must not inflate this.
    prisma.purchaseOrder.count({
      where: { companyId, supplierId, status: "SENT" },
    }),
    // Actionable open delivery only — excludes DELIVERED / CANCELLED.
    prisma.purchaseOrder.count({
      where: {
        companyId,
        supplierId,
        status: { in: ["CONFIRMED", "PARTIALLY_DELIVERED"] },
      },
    }),
    prisma.productOffer.count({
      where: { companyId, supplierId, status: "SUBMITTED" },
    }),
    prisma.productOffer.count({
      where: { companyId, supplierId, status: "CONVERTED_TO_ORDER" },
    }),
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
    countUnreadNotificationsForUser(user.id),
    loadSupplierActionRequired(),
  ]);

  // Attention panel owns actionable alerts — keep this empty to avoid duplicates.
  const alerts: DashboardAlert[] = [];

  const stats = buildSupplierAvailabilityOrderStats({
    openRequests,
    responded,
    ordersAwaitingConfirm,
    confirmedInDelivery: confirmedOrders,
    unreadNotifications,
  });

  const workflowCards = [
    {
      id: "company-requests",
      step: 1,
      title: "Requests from company",
      description: "Reply with qty, price, and delivery date.",
      href: "/supplier/requests?status=ACTION_REQUIRED",
      count: openRequests,
      emphasize: openRequests > 0,
    },
    {
      id: "send-new-item",
      step: 2,
      title: "Send new item",
      description: "Offer catalogue or new items to the company.",
      href: "/supplier/offers/new",
      emphasize: openRequests === 0,
    },
    {
      id: "accepted-offers",
      step: 3,
      title: "Accepted offers",
      description: "Company approved your offers — open the order next.",
      href: "/supplier/offers?status=CONVERTED_TO_ORDER",
      count: acceptedOffers,
      emphasize: acceptedOffers > 0 && openRequests === 0,
    },
    {
      id: "confirm-orders",
      step: 4,
      title: "Confirm orders",
      description: "Confirm purchase orders, then schedule delivery.",
      href: "/supplier/orders",
      count: ordersAwaitingConfirm,
      emphasize: ordersAwaitingConfirm > 0 && openRequests === 0,
    },
  ] as const;

  const quickActions: DashboardQuickAction[] = [
    {
      id: "requests",
      label: "Company requests",
      href: "/supplier/requests?status=ACTION_REQUIRED",
      primary: true,
    },
    {
      id: "send-offer",
      label: "Send new item",
      href: "/supplier/offers/new",
    },
    {
      id: "accepted",
      label: "Accepted offers",
      href: "/supplier/offers?status=CONVERTED_TO_ORDER",
    },
    { id: "orders", label: "Orders", href: "/supplier/orders" },
    {
      id: "catalogue",
      label: "Catalogue",
      href: "/supplier/catalogue",
    },
  ];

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
    alerts,
    stats,
    workflowCards,
    offerCounts: {
      waiting: waitingOffers,
      accepted: acceptedOffers,
    },
    quickActions,
    upcomingDeliveries,
    recentOrders: recentOrderRows,
    actionRequired,
    unreadNotifications,
    unavailable: {
      performance: "Supplier performance score is not available yet.",
    } as const,
  };
  });
}
