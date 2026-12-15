"use client"

import { useActionState } from "react"

import {
  createPermissionAction,
  createRoleAction,
  deletePermissionAction,
  deleteRoleAction,
  inviteStaffAction,
  revokeStaffInviteAction,
  setStaffUserActiveAction,
  setStaffUserRolesAction,
  updatePermissionAction,
  updateRoleAction,
  type StaffAccessActionResult,
} from "@/app/admin/staff/actions"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

function Result({ state }: { state: StaffAccessActionResult | undefined }) {
  if (!state) return null
  if (!state.ok) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    )
  }
  return (
    <div className="space-y-2 text-sm text-muted-foreground" role="status">
      {state.message ? <p>{state.message}</p> : null}
      {state.acceptUrl ? (
        <p className="break-all rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground">
          {state.acceptUrl}
        </p>
      ) : null}
    </div>
  )
}

export function InviteStaffForm({
  roles,
}: {
  roles: Array<{ id: string; name: string }>
}) {
  const [state, action, pending] = useActionState(
    inviteStaffAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <form action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-base font-semibold">Invite staff</h2>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Email</span>
        <input
          name="email"
          type="email"
          required
          disabled={pending}
          className="min-h-11 rounded-md border bg-background px-3"
        />
      </label>
      <label className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
        <input type="checkbox" name="asAdmin" disabled={pending} className="mt-1 size-4" />
        <span>
          <span className="font-medium">Administrator</span>
          <span className="block text-muted-foreground">
            Full admin access to everything, including users and roles. Staff roles below are not needed.
          </span>
        </span>
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Staff roles (optional)</legend>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {roles.map((role) => (
            <label key={role.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="roleId" value={role.id} disabled={pending} />
              {role.name}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ className: "min-h-11" }))}
      >
        {pending ? "Creating…" : "Create invitation"}
      </button>
      <Result state={state} />
    </form>
  )
}

export function AssignRolesForm({
  userId,
  roles,
  selectedRoleIds,
  isAdmin,
  isSelf,
}: {
  userId: string
  roles: Array<{ id: string; name: string }>
  selectedRoleIds: string[]
  isAdmin: boolean
  /** You cannot remove your own admin access. */
  isSelf: boolean
}) {
  const selected = new Set(selectedRoleIds)
  const [state, action, pending] = useActionState(
    setStaffUserRolesAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="userId" value={userId} />
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          name="isAdmin"
          defaultChecked={isAdmin}
          disabled={pending || (isAdmin && isSelf)}
        />
        Administrator (full admin access)
        {isAdmin && isSelf ? (
          <span className="font-normal text-muted-foreground">— your own access</span>
        ) : null}
      </label>
      {isAdmin && isSelf ? <input type="hidden" name="isAdmin" value="on" /> : null}
      <div className="grid gap-x-4 sm:grid-cols-2">
        {roles.map((role) => (
          <label key={role.id} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="roleId"
              value={role.id}
              defaultChecked={selected.has(role.id)}
              disabled={pending}
            />
            {role.name}
          </label>
        ))}
      </div>
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
      >
        {pending ? "Saving…" : "Save access"}
      </button>
      <Result state={state} />
    </form>
  )
}

export function StaffActiveForm({
  userId,
  isActive,
  isSelf,
}: {
  userId: string
  isActive: boolean
  isSelf: boolean
}) {
  const [state, action, pending] = useActionState(
    setStaffUserActiveAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="isActive" value={isActive ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending || (isSelf && isActive)}
        title={isSelf && isActive ? "You cannot disable your own account" : undefined}
        className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
      >
        {isActive ? "Disable user" : "Enable user"}
      </button>
      <Result state={state} />
    </form>
  )
}

export function RevokeStaffInviteForm({ invitationId }: { invitationId: string }) {
  const [state, action, pending] = useActionState(
    revokeStaffInviteAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <form action={action}>
      <input type="hidden" name="invitationId" value={invitationId} />
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
      >
        Revoke
      </button>
      <Result state={state} />
    </form>
  )
}

export function CreatePermissionForm() {
  const [state, action, pending] = useActionState(
    createPermissionAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <form action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-base font-semibold">Add permission</h2>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Code</span>
        <input
          name="code"
          required
          placeholder="CUSTOM_ACTION"
          disabled={pending}
          className="min-h-11 rounded-md border bg-background px-3 font-mono text-sm"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Label</span>
        <input
          name="label"
          required
          disabled={pending}
          className="min-h-11 rounded-md border bg-background px-3"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Description</span>
        <input
          name="description"
          disabled={pending}
          className="min-h-11 rounded-md border bg-background px-3"
        />
      </label>
      <button type="submit" disabled={pending} className={cn(buttonVariants({ className: "min-h-11" }))}>
        Create
      </button>
      <Result state={state} />
    </form>
  )
}

export function PermissionRowActions({
  permissionId,
  label,
  description,
  canDelete,
}: {
  permissionId: string
  label: string
  description: string | null
  canDelete: boolean
}) {
  const [updateState, updateAction, updatePending] = useActionState(
    updatePermissionAction,
    undefined as StaffAccessActionResult | undefined,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    deletePermissionAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <div className="space-y-2">
      <form action={updateAction} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <input type="hidden" name="permissionId" value={permissionId} />
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="text-xs text-muted-foreground">Label</span>
          <input
            name="label"
            defaultValue={label}
            disabled={updatePending}
            className="min-h-11 rounded-md border bg-background px-3"
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="text-xs text-muted-foreground">Description</span>
          <input
            name="description"
            defaultValue={description ?? ""}
            disabled={updatePending}
            className="min-h-11 rounded-md border bg-background px-3"
          />
        </label>
        <button
          type="submit"
          disabled={updatePending}
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          Save
        </button>
      </form>
      <Result state={updateState} />
      {canDelete ? (
        <form action={deleteAction}>
          <input type="hidden" name="permissionId" value={permissionId} />
          <button
            type="submit"
            disabled={deletePending}
            className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
          >
            Delete
          </button>
          <Result state={deleteState} />
        </form>
      ) : null}
    </div>
  )
}

export function CreateRoleForm({
  permissions,
}: {
  permissions: Array<{ id: string; code: string; label: string }>
}) {
  const [state, action, pending] = useActionState(
    createRoleAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <form action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-base font-semibold">Create role</h2>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Name</span>
        <input name="name" required disabled={pending} className="min-h-11 rounded-md border bg-background px-3" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Description</span>
        <input name="description" disabled={pending} className="min-h-11 rounded-md border bg-background px-3" />
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Permissions</legend>
        {permissions.map((permission) => (
          <label key={permission.id} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="permissionId" value={permission.id} disabled={pending} />
            <span>
              {permission.label}{" "}
              <span className="font-mono text-xs text-muted-foreground">{permission.code}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pending} className={cn(buttonVariants({ className: "min-h-11" }))}>
        Create role
      </button>
      <Result state={state} />
    </form>
  )
}

export function EditRoleForm({
  roleId,
  name,
  description,
  permissions,
  selectedPermissionIds,
}: {
  roleId: string
  name: string
  description: string | null
  permissions: Array<{ id: string; code: string; label: string }>
  selectedPermissionIds: string[]
}) {
  const selected = new Set(selectedPermissionIds)
  const [updateState, updateAction, updatePending] = useActionState(
    updateRoleAction,
    undefined as StaffAccessActionResult | undefined,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteRoleAction,
    undefined as StaffAccessActionResult | undefined,
  )
  return (
    <div className="space-y-3">
      <form action={updateAction} className="space-y-3">
        <input type="hidden" name="roleId" value={roleId} />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Name</span>
          <input
            name="name"
            defaultValue={name}
            required
            disabled={updatePending}
            className="min-h-11 rounded-md border bg-background px-3"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Description</span>
          <input
            name="description"
            defaultValue={description ?? ""}
            disabled={updatePending}
            className="min-h-11 rounded-md border bg-background px-3"
          />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Permissions</legend>
          {permissions.map((permission) => (
            <label key={permission.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="permissionId"
                value={permission.id}
                defaultChecked={selected.has(permission.id)}
                disabled={updatePending}
              />
              {permission.label}
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          disabled={updatePending}
          className={cn(buttonVariants({ className: "min-h-11" }))}
        >
          Save role
        </button>
        <Result state={updateState} />
      </form>
      <form action={deleteAction}>
        <input type="hidden" name="roleId" value={roleId} />
        <button
          type="submit"
          disabled={deletePending}
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          Delete role
        </button>
        <Result state={deleteState} />
      </form>
    </div>
  )
}
