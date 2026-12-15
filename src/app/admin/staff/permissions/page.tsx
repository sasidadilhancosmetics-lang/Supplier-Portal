import type { Metadata } from "next"
import Link from "next/link"

import {
  CreatePermissionForm,
  PermissionRowActions,
} from "@/components/admin/staff-access-forms"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { requireAdminPage } from "@/lib/auth/guards"
import { listStaffAccessOverview } from "@/lib/staff-access/service"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Permissions",
  description: "Company staff permission catalog.",
}

export const instant = false

export default async function AdminStaffPermissionsPage() {
  await requireAdminPage()
  const data = await listStaffAccessOverview({ permissions: true })

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Permissions</h1>
          <p className="text-base leading-7 text-muted-foreground">
            Catalog keys used by staff guards. System-seeded codes cannot be
            deleted; custom codes can be removed when unused by roles.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/staff"
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Users
          </Link>
          <Link
            href="/admin/staff/roles"
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Roles
          </Link>
        </div>
      </header>

      <CreatePermissionForm />

      <section className="space-y-4">
        <h2 className="text-lg font-medium">Catalog</h2>
        {data.permissions.map((permission) => (
          <article key={permission.id} className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-muted px-2 py-1 text-sm">{permission.code}</code>
              {permission.isSystem ? <Badge variant="secondary">System</Badge> : null}
              <span className="text-sm text-muted-foreground">
                used by {permission._count.roles} role
                {permission._count.roles === 1 ? "" : "s"}
              </span>
            </div>
            <PermissionRowActions
              permissionId={permission.id}
              label={permission.label}
              description={permission.description}
              canDelete={!permission.isSystem && permission._count.roles === 0}
            />
          </article>
        ))}
      </section>
    </div>
  )
}
