import type { StaffPermissionCode } from "@/lib/auth/staff-permission-codes";

import type { AuthState } from "@/lib/auth/types";

export type NavItem = {
  href: string;
  label: string;
  /** Optional unread / action badge shown in the header. */
  badgeCount?: number;
};

function hasAny(
  granted: ReadonlySet<StaffPermissionCode>,
  codes: readonly StaffPermissionCode[],
) {
  return codes.some((code) => granted.has(code));
}

/**
 * Role- and permission-aware primary nav.
 * Only links to routes that exist and the user can enter.
 * ADMIN bypasses staff permission gates for staff-area routes.
 */
export function navItemsForAuth(
  auth: AuthState,
  staffPermissions: ReadonlySet<StaffPermissionCode> = new Set(),
): readonly NavItem[] {
  if (auth.status !== "provisioned") {
    return [];
  }

  const role = auth.user.role;

  if (role === "SUPPLIER") {
    return [
      { href: "/supplier", label: "Dashboard" },
      { href: "/supplier/requests", label: "Requests" },
      { href: "/supplier/offers", label: "Send offer" },
      { href: "/supplier/catalogue", label: "Catalogue" },
      { href: "/supplier/orders", label: "Orders" },
      { href: "/supplier/deliveries", label: "Deliveries" },
      { href: "/supplier/notifications", label: "Notifications" },
      { href: "/supplier/profile", label: "Profile" },
    ];
  }

  if (role === "ADMIN") {
    return [
      { href: "/admin", label: "Dashboard" },
      { href: "/admin/suppliers", label: "Suppliers" },
      { href: "/admin/staff", label: "Users" },
      { href: "/admin/staff/roles", label: "Roles" },
      { href: "/admin/staff/permissions", label: "Permissions" },
      { href: "/admin/settings/integrations", label: "Integrations" },
      { href: "/staff/osf", label: "OSF board" },
      { href: "/staff/osf-imports", label: "OSF Imports" },
      { href: "/staff/requests", label: "Company Requests" },
      { href: "/staff/offers", label: "Supplier Offers" },
      { href: "/staff/supplier-prices", label: "Supplier Prices" },
      { href: "/staff/price-comparison", label: "Price Comparison" },
      { href: "/staff/orders", label: "Orders" },
      { href: "/staff/deliveries", label: "Deliveries" },
      { href: "/staff/notifications", label: "Notifications" },
    ];
  }

  if (role === "STAFF") {
    const items: NavItem[] = [{ href: "/staff", label: "Dashboard" }];

    if (
      hasAny(staffPermissions, [
        "MANAGE_REQUIREMENTS",
        "CONFIRM_REQUIREMENT",
        "SEND_SUPPLIER_REQUEST",
      ])
    ) {
      if (staffPermissions.has("SEND_SUPPLIER_REQUEST")) {
        items.push({ href: "/staff/osf", label: "OSF board" });
      }
      items.push({ href: "/staff/osf-imports", label: "OSF Imports" });
    }
    // Product browse/order is the OSF board only (no separate Products tab).
    // Company Requests = requests we sent to suppliers (not internal requirement drafts).
    if (staffPermissions.has("SEND_SUPPLIER_REQUEST")) {
      items.push({ href: "/staff/requests", label: "Company Requests" });
      items.push({ href: "/staff/offers", label: "Supplier Offers" });
      items.push({ href: "/staff/supplier-prices", label: "Supplier Prices" });
      items.push({ href: "/staff/price-comparison", label: "Price Comparison" });
    }
    if (staffPermissions.has("ALLOCATE_ORDER")) {
      items.push({ href: "/staff/orders", label: "Orders" });
    }
    if (staffPermissions.has("VERIFY_DELIVERY")) {
      items.push({ href: "/staff/deliveries", label: "Deliveries" });
    }
    if (staffPermissions.has("MANAGE_SUPPLIERS")) {
      items.push({ href: "/staff/suppliers", label: "Supplier brands" });
    }
    if (staffPermissions.has("LINK_COSMO_SUPPLIERS")) {
      items.push({ href: "/staff/cosmo-suppliers", label: "Link Cosmo suppliers" });
    }
    items.push({ href: "/staff/notifications", label: "Notifications" });

    return items;
  }

  return [];
}

const companySidebarGroups = [
  { label: null, routes: [["/admin"], ["/staff"]] },
  {
    label: "Purchasing",
    routes: [
      ["/staff/osf", "OSF board"],
      ["/staff/osf-imports"],
      ["/staff/requests", "Company Requests"],
      ["/staff/offers", "Supplier Offers"],
      ["/staff/supplier-prices"],
      ["/staff/price-comparison"],
      ["/staff/orders", "Purchase Orders"],
      ["/staff/deliveries"],
    ],
  },
  { label: "Suppliers", routes: [["/admin/suppliers", "Supplier Management"], ["/staff/suppliers"], ["/staff/cosmo-suppliers"]] },
  { label: "Insights", routes: [] },
  {
    label: "Administration",
    routes: [
      ["/admin/staff", "Users"],
      ["/admin/staff/roles", "Roles"],
      ["/admin/staff/permissions", "Permissions"],
      ["/admin/settings/integrations"],
    ],
  },
] as const;

/** Group only destinations already authorized by navItemsForAuth. */
export function groupCompanySidebar(items: readonly NavItem[], pathname = "") {
  const byHref = new Map(items.map((item) => [item.href, item]));
  const product = /^\/staff\/products\/([^/]+)(\/prices)?\/?$/.exec(pathname);
  // Contextual price comparison only while on that page (Products tab removed).
  const priceComparison: NavItem | null = product && product[2] && product[1] !== "new" &&
    byHref.has("/staff/requests")
    ? { href: `/staff/products/${product[1]}/prices`, label: "Product Price Comparison" }
    : null;

  return companySidebarGroups.flatMap(({ label, routes }) => {
    const links = routes.flatMap(([href, caption]) => {
      const item = byHref.get(href);
      return item ? [{ ...item, label: caption ?? item.label }] : [];
    });
    if (label === "Insights" && priceComparison) links.push(priceComparison);
    return links.length ? [{ label, links }] : [];
  });
}

export function activeCompanyDestination(pathname: string, items: readonly NavItem[]) {
  const normalized = pathname.replace(/\/$/, "");
  const exact = items.find(({ href }) => href === normalized);
  if (exact) return exact;

  if (normalized.startsWith("/staff/offers")) {
    return items.find(({ href }) => href === "/staff/offers");
  }
  return items.find(({ href }) =>
    href !== "/admin" && href !== "/staff" && href !== "/supplier" && normalized.startsWith(`${href}/`));
}

/** Default dashboard path after login for a provisioned user. */
export function homeDashboardHref(auth: AuthState): string | null {
  if (auth.status !== "provisioned") return null;
  switch (auth.user.role) {
    case "ADMIN":
      return "/admin";
    case "STAFF":
      return "/staff";
    case "SUPPLIER":
      return "/supplier";
    default:
      return null;
  }
}

/** Attach unread notification badge for supplier nav (session-scoped). */
export function withSupplierNotificationBadge(
  items: readonly NavItem[],
  unreadCount: number,
): readonly NavItem[] {
  if (unreadCount <= 0) return items;
  return items.map((item) =>
    item.href === "/supplier/notifications"
      ? { ...item, badgeCount: unreadCount }
      : item,
  );
}

/** Attach unread badge for company (admin/staff) notifications nav. */
export function withCompanyNotificationBadge(
  items: readonly NavItem[],
  unreadCount: number,
): readonly NavItem[] {
  if (unreadCount <= 0) return items;
  return items.map((item) =>
    item.href === "/staff/notifications"
      ? { ...item, badgeCount: unreadCount }
      : item,
  );
}

/** @deprecated Prefer navItemsForAuth */
export function navAreasForAuth(auth: AuthState) {
  return navItemsForAuth(auth);
}
