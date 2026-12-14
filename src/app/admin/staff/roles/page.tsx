import type { Metadata } from "next"
import Link from "next/link"

import {
  CreateRoleForm,
  EditRoleForm,
} from "@/components/admin/staff-access-forms"
import { buttonVariants } from "@/components/ui/button"
import { requireAdminPage } from "@/lib/auth/guards"
import { listStaffAccessOverview } from "@/lib/staff-access/service"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Roles",
  description: "Pack permissions into staff roles.",
}

export const instant = false

export default async function AdminStaffRolesPage() {
  await requireAdminPage()
  const data = await listStaffAccessOverview()
  const permissionOptions = data.permissions.map((permission) => ({
    id: permission.id,
    code: permission.code,
    label: permission.label,
  }))

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Roles</h1>
          <p className="text-base leading-7 text-muted-foreground">
            Roles are packs of permissions assigned to staff users. Effective
            access is the union of every assigned role.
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
            href="/admin/staff/permissions"
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Permissions
          </Link>
        </div>
      </header>

      <CreateRoleForm permissions={permissionOptions} />

      <section className="space-y-4">
        <h2 className="text-lg font-medium">Existing roles</h2>
        {data.roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No roles yet.</p>
        ) : (
          data.roles.map((role) => (
            <article key={role.id} className="space-y-3 rounded-xl border bg-card p-4">
              <div>
                <h3 className="font-medium">{role.name}</h3>
                <p className="text-sm text-muted-foreground">
                  {role.description ?? "No description"} · {role.userCount} user
                  {role.userCount === 1 ? "" : "s"}
                </p>
              </div>
              <EditRoleForm
                roleId={role.id}
                name={role.name}
                description={role.description}
                permissions={permissionOptions}
                selectedPermissionIds={role.permissions.map((permission) => permission.id)}
              />
            </article>
          ))
        )}
      </section>
    </div>
  )
}
