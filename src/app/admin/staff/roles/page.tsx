import type { Metadata } from "next"
import Link from "next/link"

import {
  CreateRoleForm,
  EditRoleForm,
} from "@/components/admin/staff-access-forms"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { requireAdminPage } from "@/lib/auth/guards"
import { listStaffAccessOverview } from "@/lib/staff-access/service"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Roles",
  description: "Pack permissions into staff roles.",
}

export const instant = false

const SHOWN_PERMISSIONS = 6

export default async function AdminStaffRolesPage() {
  await requireAdminPage()
  const data = await listStaffAccessOverview({ permissions: true })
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
            A role is a pack of permissions for staff. A user&apos;s access is every role combined.
            For full control, invite or edit the user as Administrator on the Users page instead.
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

      <details className="rounded-xl border bg-card" open={data.roles.length === 0}>
        <summary className="min-h-11 cursor-pointer list-none px-4 py-3 text-base font-semibold">
          Create a role
        </summary>
        <div className="border-t p-4">
          <CreateRoleForm permissions={permissionOptions} />
        </div>
      </details>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">
          Roles <span className="text-muted-foreground">({data.roles.length})</span>
        </h2>
        {data.roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No roles yet.</p>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {data.roles.map((role) => (
              <li key={role.id} className="rounded-xl border bg-card">
                <details>
                  <summary className="cursor-pointer list-none space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-medium">{role.name}</h3>
                      <span className="text-sm text-muted-foreground">
                        {role.userCount} user{role.userCount === 1 ? "" : "s"}
                      </span>
                    </div>
                    {role.description ? (
                      <p className="text-sm text-muted-foreground">{role.description}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-1.5">
                      {role.permissions.slice(0, SHOWN_PERMISSIONS).map((permission) => (
                        <Badge key={permission.id} variant="outline">
                          {permission.label}
                        </Badge>
                      ))}
                      {role.permissions.length > SHOWN_PERMISSIONS ? (
                        <Badge variant="secondary">
                          +{role.permissions.length - SHOWN_PERMISSIONS} more
                        </Badge>
                      ) : null}
                      {role.permissions.length === 0 ? (
                        <Badge variant="secondary">No permissions</Badge>
                      ) : null}
                    </div>
                  </summary>
                  <div className="border-t bg-muted/20 p-4">
                    <EditRoleForm
                      roleId={role.id}
                      name={role.name}
                      description={role.description}
                      permissions={permissionOptions}
                      selectedPermissionIds={role.permissions.map((permission) => permission.id)}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
