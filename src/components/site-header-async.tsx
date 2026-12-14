import { Suspense } from "react";

import type { StaffPermissionCode } from "@/lib/auth/staff-permission-codes";

import { SiteHeader } from "@/components/site-header";
import {
  navItemsForAuth,
  withCompanyNotificationBadge,
  withSupplierNotificationBadge,
} from "@/lib/auth/nav";
import { loadStaffPermissionCodes } from "@/lib/auth/permissions";
import { getAuthState } from "@/lib/auth/session";
import type { AuthState } from "@/lib/auth/types";
import { countUnreadNotificationsForUser } from "@/lib/notifications";
import type { NavItem } from "@/lib/auth/nav";

async function SiteHeaderWithBadges({
  auth,
  navItems,
}: {
  auth: Extract<AuthState, { status: "provisioned" }>;
  navItems: readonly NavItem[];
}) {
  const unread = await countUnreadNotificationsForUser(auth.user.id);
  let badged = navItems;
  if (auth.user.role === "SUPPLIER") {
    badged = withSupplierNotificationBadge(navItems, unread);
  } else if (auth.user.role === "ADMIN" || auth.user.role === "STAFF") {
    badged = withCompanyNotificationBadge(navItems, unread);
  }
  return <SiteHeader auth={auth} navItems={badged} />;
}

export async function SiteHeaderAsync() {
  const auth = await getAuthState();
  if (auth.status !== "provisioned") {
    return <SiteHeader auth={auth} navItems={navItemsForAuth(auth)} />;
  }

  const staffPermissions =
    auth.user.role === "STAFF"
      ? await loadStaffPermissionCodes(auth.user.id)
      : new Set<StaffPermissionCode>();

  const navItems = navItemsForAuth(auth, staffPermissions);

  // Stream unread badges after shell nav — sidebar can paint without waiting
  // on the notification COUNT round-trip.
  return (
    <Suspense fallback={<SiteHeader auth={auth} navItems={navItems} />}>
      <SiteHeaderWithBadges auth={auth} navItems={navItems} />
    </Suspense>
  );
}

export function SiteHeaderFallback() {
  // Preserve sidebar geometry so soft navigations do not collapse main content
  // into a full-width flash while the authenticated shell streams.
  return (
    <>
      <aside
        aria-hidden
        className="company-sidebar fixed inset-y-0 start-0 z-30 flex-col border-e border-sidebar-border bg-sidebar"
        data-collapsed="false"
      >
        <div className="flex shrink-0 items-center border-b border-sidebar-border p-2">
          <div className="h-11 w-28 animate-pulse rounded-lg bg-muted" />
        </div>
        <div className="flex flex-1 flex-col gap-2 p-2">
          <div className="h-11 animate-pulse rounded-lg bg-muted" />
          <div className="h-11 animate-pulse rounded-lg bg-muted" />
          <div className="h-11 animate-pulse rounded-lg bg-muted" />
        </div>
      </aside>
      <header className="sticky top-0 z-40 border-b border-border bg-background/95">
        <div className="mx-auto flex min-h-14 w-full max-w-5xl items-center justify-between gap-3 px-3 sm:px-4">
          <div className="h-6 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-11 w-24 animate-pulse rounded-lg bg-muted" />
        </div>
      </header>
    </>
  );
}
