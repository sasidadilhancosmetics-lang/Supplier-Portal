import type { Metadata } from "next"
import Link from "next/link"

import {
  AssignRolesForm,
  InviteStaffForm,
  RevokeStaffInviteForm,
  StaffActiveForm,
} from "@/components/admin/staff-access-forms"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { requireAdminPage } from "@/lib/auth/guards"
import { listStaffAccessOverview } from "@/lib/staff-access/service"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Users",
  description: "Invite staff and assign company roles.",
}

export const instant = false

function formatWhen(value: Date | null) {
  if (!value) return "—"
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value)
}

export default async function AdminStaffUsersPage() {
  await requireAdminPage()
  const data = await listStaffAccessOverview()
  const roleOptions = data.roles.map((role) => ({ id: role.id, name: role.name }))

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Users</h1>
          <p className="text-base leading-7 text-muted-foreground">
            Invite company staff and assign roles. Auth0 links on accept with a
            verified matching email — same rule as supplier invites.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/staff/roles"
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Roles
          </Link>
          <Link
            href="/admin/staff/permissions"
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Permissions
          </Link>
        </div>
      </header>

      <InviteStaffForm roles={roleOptions} />

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Staff</h2>
        <div className="space-y-4">
          {data.users.length === 0 ? (
            <p className="text-sm text-muted-foreground">No staff users yet.</p>
          ) : (
            data.users.map((user) => (
              <article
                key={user.id}
                className="space-y-3 rounded-xl border bg-card p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{user.email}</p>
                    <p className="text-sm text-muted-foreground">
                      {user.name ?? "—"} · Auth0 {user.linked ? "linked" : "not linked"} ·
                      last login {formatWhen(user.lastLoginAt)}
                    </p>
                  </div>
                  <Badge variant={user.isActive ? "default" : "secondary"}>
                    {user.isActive ? "Active" : "Disabled"}
                  </Badge>
                </div>
                <AssignRolesForm
                  userId={user.id}
                  roles={roleOptions}
                  selectedRoleIds={user.roles.map((role) => role.id)}
                />
                <StaffActiveForm userId={user.id} isActive={user.isActive} />
              </article>
            ))
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Staff invitations</h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-3 py-3 font-medium">Email</th>
                <th className="px-3 py-3 font-medium">Roles</th>
                <th className="px-3 py-3 font-medium">State</th>
                <th className="px-3 py-3 font-medium">Expires</th>
                <th className="px-3 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.invitations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-muted-foreground">
                    No invitations yet.
                  </td>
                </tr>
              ) : (
                data.invitations.map((invite) => (
                  <tr key={invite.id} className="border-b last:border-0">
                    <td className="px-3 py-3">{invite.invitedEmail}</td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {invite.roles.length
                        ? invite.roles.map((role) => role.name).join(", ")
                        : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="outline">{invite.status}</Badge>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {formatWhen(invite.expiresAt)}
                    </td>
                    <td className="px-3 py-3">
                      {invite.status === "PENDING" ? (
                        <RevokeStaffInviteForm invitationId={invite.id} />
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
