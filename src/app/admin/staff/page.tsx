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
  description: "Invite users and set their access.",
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
  const me = await requireAdminPage()
  const data = await listStaffAccessOverview({ users: true, invitations: true })
  const roleOptions = data.roles.map((role) => ({ id: role.id, name: role.name }))
  const pendingInvites = data.invitations.filter((invite) => invite.status === "PENDING")

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Users</h1>
          <p className="text-base leading-7 text-muted-foreground">
            Invite people, then give them an Administrator role or staff roles. They sign up from
            the emailed link and land in the portal with that access.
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

      <details className="rounded-xl border bg-card" open={data.users.length <= 1}>
        <summary className="min-h-11 cursor-pointer list-none px-4 py-3 text-base font-semibold">
          Invite a user
        </summary>
        <div className="border-t p-4">
          <InviteStaffForm roles={roleOptions} />
        </div>
      </details>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">
          Users <span className="text-muted-foreground">({data.users.length})</span>
        </h2>
        {data.users.length === 0 ? (
          <p className="text-sm text-muted-foreground">No users yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {data.users.map((user) => (
              <li key={user.id}>
                <details className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{user.email}</p>
                      <p className="text-sm text-muted-foreground">
                        {user.name ?? "No name"} · {user.linked ? "signed in before" : "not signed in yet"} ·
                        last login {formatWhen(user.lastLoginAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {user.isAdmin ? <Badge>Administrator</Badge> : null}
                      {user.roles.map((role) => (
                        <Badge key={role.id} variant="outline">
                          {role.name}
                        </Badge>
                      ))}
                      {!user.isAdmin && user.roles.length === 0 ? (
                        <Badge variant="secondary">No access yet</Badge>
                      ) : null}
                      {user.isActive ? null : <Badge variant="secondary">Disabled</Badge>}
                    </div>
                  </summary>
                  <div className="space-y-3 border-t bg-muted/20 px-4 py-4">
                    <AssignRolesForm
                      userId={user.id}
                      roles={roleOptions}
                      selectedRoleIds={user.roles.map((role) => role.id)}
                      isAdmin={user.isAdmin}
                      isSelf={user.id === me.id}
                    />
                    <StaffActiveForm
                      userId={user.id}
                      isActive={user.isActive}
                      isSelf={user.id === me.id}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">
          Invitations{" "}
          <span className="text-muted-foreground">({pendingInvites.length} pending)</span>
        </h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-3 py-3 font-medium">Email</th>
                <th className="px-3 py-3 font-medium">Access</th>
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
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {invite.asAdmin ? <Badge>Administrator</Badge> : null}
                        {invite.roles.map((role) => (
                          <Badge key={role.id} variant="outline">
                            {role.name}
                          </Badge>
                        ))}
                        {!invite.asAdmin && invite.roles.length === 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : null}
                      </div>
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
