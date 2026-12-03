import { Suspense } from "react";

import type { StaffPermissionCode } from "@/generated/prisma/client";

import { BrandLogo } from "@/components/brand-logo";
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
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-3 sm:py-4">
        <div className="max-w-[11rem] sm:max-w-[13.5rem]" aria-hidden>
          <BrandLogo variant="responsive" size="md" decorative />
        </div>
        <div
          className="h-11 w-24 animate-pulse rounded-lg bg-muted"
          aria-hidden
        />
      </div>
    </header>
  );
}
