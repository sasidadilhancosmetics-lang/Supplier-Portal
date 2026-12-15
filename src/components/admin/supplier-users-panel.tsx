"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  inviteSupplierUserAction,
  revokeInvitationAction,
  setSupplierUserActiveAction,
  type InviteActionResult,
  type UserActionResult,
} from "@/app/admin/suppliers/users-actions";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type UserRow = {
  id: string;
  email: string;
  name: string | null;
  isActive: boolean;
  linked: boolean;
  lastLoginAt: Date | string | null;
};

type InviteRow = {
  id: string;
  invitedEmail: string;
  status: string;
  expiresAt: Date | string;
  createdAt: Date | string;
};

const fieldClass =
  "min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function formatWhen(value: Date | string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function SupplierUsersPanel({
  supplierId,
  users,
  invitations,
}: {
  supplierId: string;
  users: UserRow[];
  invitations: InviteRow[];
}) {
  const [inviteState, inviteAction, invitePending] = useActionState(
    inviteSupplierUserAction,
    undefined as InviteActionResult | undefined,
  );
  const [revokeState, revokeAction, revokePending] = useActionState(
    revokeInvitationAction,
    undefined as UserActionResult | undefined,
  );
  const [activeState, activeAction, activePending] = useActionState(
    setSupplierUserActiveAction,
    undefined as UserActionResult | undefined,
  );

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">Supplier users</h2>
        <p className="text-sm text-muted-foreground">
          Invite people to this supplier company using the same Auth0 accept
          flow as company staff: email is the invitation destination only;
          identity links on accept with a verified matching address. Supplier
          role and isolation stay unchanged.
        </p>
        <p className="text-sm text-muted-foreground">
          Company staff invites live under{" "}
          <Link href="/admin/staff" className="underline">
            Administration → Users
          </Link>
          .
        </p>
      </div>

      <form
        action={inviteAction}
        className="space-y-3 rounded-xl border bg-card p-4"
      >
        <h3 className="text-base font-semibold">Invite supplier user</h3>
        <input type="hidden" name="supplierId" value={supplierId} />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Email</span>
          <input
            className={fieldClass}
            type="email"
            name="email"
            required
            placeholder="user@example.com"
            autoComplete="email"
            disabled={invitePending}
          />
        </label>
        <button
          type="submit"
          disabled={invitePending}
          className={cn(buttonVariants({ className: "min-h-11" }))}
        >
          {invitePending ? "Creating…" : "Create invitation"}
        </button>
      </form>

      {inviteState && !inviteState.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {inviteState.error}
        </p>
      ) : null}

      {inviteState?.ok && inviteState.acceptUrl ? (
        <div
          className="space-y-2 rounded-xl border bg-muted/40 px-4 py-3 text-sm leading-6"
          role="status"
        >
          <p className="font-medium text-foreground">Invitation created</p>
          <p className="text-muted-foreground">
            {inviteState.emailed
              ? "Invitation emailed. The link is below if you also want to send it yourself."
              : "No email was sent. Copy the link and send it yourself; it is shown only once."}
          </p>
          <p className="break-all rounded-md border bg-background px-3 py-2 font-mono text-xs text-foreground">
            {inviteState.acceptUrl}
          </p>
          {inviteState.expiresAt ? (
            <p className="text-muted-foreground">
              Expires {formatWhen(inviteState.expiresAt)}
            </p>
          ) : null}
        </div>
      ) : null}

      {(revokeState && !revokeState.ok) || (activeState && !activeState.ok) ? (
        <p role="alert" className="text-sm text-destructive">
          {revokeState && !revokeState.ok
            ? revokeState.error
            : activeState && !activeState.ok
              ? activeState.error
              : null}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-3 py-3 font-medium">User</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Auth0</th>
              <th className="px-3 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-4 text-muted-foreground">
                  No linked users yet.
                </td>
              </tr>
            ) : (
              users.map((user) => (
                <tr key={user.id} className="border-b last:border-0">
                  <td className="px-3 py-3">
                    <div className="flex flex-col">
                      <span className="font-medium">{user.email}</span>
                      <span className="text-muted-foreground">
                        {user.name ?? "—"}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <Badge variant={user.isActive ? "default" : "secondary"}>
                      {user.isActive ? "Active" : "Disabled"}
                    </Badge>
                  </td>
                  <td className="px-3 py-3 text-muted-foreground">
                    {user.linked ? "Linked" : "Not linked"}
                  </td>
                  <td className="px-3 py-3">
                    <form action={activeAction}>
                      <input type="hidden" name="supplierId" value={supplierId} />
                      <input type="hidden" name="userId" value={user.id} />
                      <input
                        type="hidden"
                        name="isActive"
                        value={user.isActive ? "false" : "true"}
                      />
                      <button
                        type="submit"
                        disabled={activePending}
                        className={cn(
                          buttonVariants({
                            variant: "outline",
                            className: "min-h-11",
                          }),
                        )}
                      >
                        {user.isActive ? "Disable" : "Enable"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-base font-medium">Invitations</h3>
        <div className="overflow-x-auto rounded-lg border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-3 py-3 font-medium">Email</th>
                <th className="px-3 py-3 font-medium">State</th>
                <th className="px-3 py-3 font-medium">Expires</th>
                <th className="px-3 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invitations.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-muted-foreground">
                    No invitations yet.
                  </td>
                </tr>
              ) : (
                invitations.map((invite) => (
                  <tr key={invite.id} className="border-b last:border-0">
                    <td className="px-3 py-3">{invite.invitedEmail}</td>
                    <td className="px-3 py-3">
                      <Badge variant="outline">{invite.status}</Badge>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {formatWhen(invite.expiresAt)}
                    </td>
                    <td className="px-3 py-3">
                      {invite.status === "PENDING" ? (
                        <form action={revokeAction}>
                          <input
                            type="hidden"
                            name="supplierId"
                            value={supplierId}
                          />
                          <input
                            type="hidden"
                            name="invitationId"
                            value={invite.id}
                          />
                          <button
                            type="submit"
                            disabled={revokePending}
                            className={cn(
                              buttonVariants({
                                variant: "outline",
                                className: "min-h-11",
                              }),
                            )}
                          >
                            Revoke
                          </button>
                        </form>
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
      </div>
    </section>
  );
}
