"use client"

import { Popover } from "@base-ui/react/popover"
import Link from "next/link"
import { useState, type ReactNode } from "react"

import { loadBellNotificationsAction, markBellNotificationsReadAction } from "@/app/notifications/actions"
import { cn } from "@/lib/utils"

type Rows = Awaited<ReturnType<typeof loadBellNotificationsAction>>

export function NotificationBell({ workspace, unread, className, children }: {
  workspace: "supplier" | "company"
  unread: number
  className: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Rows | null>(null)
  const [failed, setFailed] = useState(false)

  async function load() {
    setFailed(false)
    try {
      setRows(await loadBellNotificationsAction(workspace))
    } catch {
      setFailed(true)
    }
  }

  async function handleMarkAll() {
    try {
      await markBellNotificationsReadAction()
      await load()
    } catch {
      setFailed(true)
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={(next) => {
      setOpen(next)
      if (next) void load()
    }}>
      <Popover.Trigger aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        title="Notifications" className={cn(className, "relative")}>
        {children}
        {unread > 0 ? (
          <span aria-hidden="true" className="absolute end-0 top-0 min-w-4 rounded-md bg-primary px-1 text-center text-[10px] font-semibold text-primary-foreground">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} collisionPadding={12} className="z-50">
          <Popover.Popup aria-label="Notifications" className="flex max-h-[70dvh] w-[calc(100vw-1.5rem)] max-w-sm flex-col rounded-lg border border-border bg-card shadow-lg">
            <div className="flex min-h-11 items-center justify-between gap-2 border-b px-3">
              <p className="font-semibold">Notifications</p>
              {rows?.some((row) => row.unread) ? (
                <button type="button" onClick={handleMarkAll} className="min-h-11 text-sm underline underline-offset-4">
                  Mark all as read
                </button>
              ) : null}
            </div>
            {failed ? (
              <p role="alert" className="p-3 text-sm text-destructive">Unable to load notifications.</p>
            ) : !rows ? (
              <p role="status" className="p-3 text-sm text-muted-foreground">Loading…</p>
            ) : !rows.length ? (
              <p className="p-3 text-sm text-muted-foreground">No notifications yet.</p>
            ) : (
              <ul className="min-h-0 divide-y overflow-y-auto overscroll-contain">
                {rows.map((row) => (
                  <li key={row.id}>
                    <Link href={row.href} prefetch={false} className={cn("block space-y-1 p-3 hover:bg-secondary", row.unread && "bg-primary/5")}
                      onClick={() => {
                        setOpen(false)
                        if (row.unread) void markBellNotificationsReadAction(row.id)
                      }}>
                      <p className={cn("text-sm", row.unread ? "font-bold" : "font-medium")}>{row.title}</p>
                      <p className="text-sm text-muted-foreground">{row.body}</p>
                      <p className="text-xs text-muted-foreground">{row.createdAtLabel}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
