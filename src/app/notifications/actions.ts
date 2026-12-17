"use server"

import { revalidatePath } from "next/cache"

import {
  listNotificationsForCurrentCompanyUser,
  listNotificationsForCurrentSupplier,
  markAllNotificationsReadForCurrentUser,
  markNotificationRead,
} from "@/lib/notifications"

// Each lister runs its own role guard, so a forged workspace value gains nothing.
export async function loadBellNotificationsAction(workspace: "supplier" | "company") {
  const rows = workspace === "supplier"
    ? await listNotificationsForCurrentSupplier()
    : await listNotificationsForCurrentCompanyUser()
  const base = workspace === "supplier" ? "/supplier" : "/staff"
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    createdAtLabel: row.createdAtLabel,
    unread: row.status === "UNREAD",
    href: row.entityType === "AvailabilityOffer" && row.entityId
      ? `${base}/notifications/open?offerId=${encodeURIComponent(row.entityId)}&notificationId=${encodeURIComponent(row.id)}`
      : row.href,
  }))
}

/** Marks one notification read, or all of them when no id is given. */
export async function markBellNotificationsReadAction(id?: string) {
  if (id) await markNotificationRead(id)
  else await markAllNotificationsReadForCurrentUser()
  revalidatePath("/", "layout")
}
