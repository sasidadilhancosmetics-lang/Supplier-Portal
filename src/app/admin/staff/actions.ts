"use server"

import { revalidatePath } from "next/cache"

import {
  isStaffAccessError,
  staffAccessErrorMessage,
} from "@/lib/staff-access/errors"
import {
  createStaffInvitation,
  revokeStaffInvitation,
} from "@/lib/staff-access/invitations"
import {
  createPermission,
  createRole,
  deletePermission,
  deleteRole,
  setStaffUserActive,
  setStaffUserRoles,
  updatePermission,
  updateRole,
} from "@/lib/staff-access/service"

export type StaffAccessActionResult =
  | { ok: true; acceptUrl?: string; message?: string }
  | { ok: false; error: string }

function revalidateStaffAccess() {
  revalidatePath("/admin/staff")
  revalidatePath("/admin/staff/roles")
  revalidatePath("/admin/staff/permissions")
}

export async function createPermissionAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await createPermission({
      code: String(formData.get("code") ?? ""),
      label: String(formData.get("label") ?? ""),
      description: String(formData.get("description") ?? ""),
    })
    revalidateStaffAccess()
    return { ok: true, message: "Permission created." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function updatePermissionAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await updatePermission({
      permissionId: String(formData.get("permissionId") ?? ""),
      label: String(formData.get("label") ?? ""),
      description: String(formData.get("description") ?? ""),
    })
    revalidateStaffAccess()
    return { ok: true, message: "Permission updated." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function deletePermissionAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await deletePermission(String(formData.get("permissionId") ?? ""))
    revalidateStaffAccess()
    return { ok: true, message: "Permission deleted." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function createRoleAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await createRole({
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
      permissionIds: formData.getAll("permissionId").map(String),
    })
    revalidateStaffAccess()
    return { ok: true, message: "Role created." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function updateRoleAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await updateRole({
      roleId: String(formData.get("roleId") ?? ""),
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
      permissionIds: formData.getAll("permissionId").map(String),
    })
    revalidateStaffAccess()
    return { ok: true, message: "Role updated." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function deleteRoleAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await deleteRole(String(formData.get("roleId") ?? ""))
    revalidateStaffAccess()
    return { ok: true, message: "Role deleted." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function setStaffUserRolesAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await setStaffUserRoles({
      userId: String(formData.get("userId") ?? ""),
      roleIds: formData.getAll("roleId").map(String),
      isAdmin: formData.get("isAdmin") === "on",
    })
    revalidateStaffAccess()
    return { ok: true, message: "Access updated." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function setStaffUserActiveAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await setStaffUserActive({
      userId: String(formData.get("userId") ?? ""),
      isActive: String(formData.get("isActive") ?? "") === "true",
    })
    revalidateStaffAccess()
    return { ok: true, message: "User updated." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}

export async function inviteStaffAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    const result = await createStaffInvitation({
      email: String(formData.get("email") ?? ""),
      roleIds: formData.getAll("roleId").map(String),
      asAdmin: formData.get("asAdmin") === "on",
    })
    revalidateStaffAccess()
    return {
      ok: true,
      acceptUrl: result.acceptUrl,
      message: result.emailed
        ? "Invitation emailed. The link is below if you also want to send it yourself."
        : "Invitation created, but no email was sent. Copy the link and send it yourself.",
    }
  } catch (error) {
    return {
      ok: false,
      error: isStaffAccessError(error)
        ? error.message
        : staffAccessErrorMessage(error),
    }
  }
}

export async function revokeStaffInviteAction(
  _prev: StaffAccessActionResult | undefined,
  formData: FormData,
): Promise<StaffAccessActionResult> {
  try {
    await revokeStaffInvitation(String(formData.get("invitationId") ?? ""))
    revalidateStaffAccess()
    return { ok: true, message: "Invitation revoked." }
  } catch (error) {
    return { ok: false, error: staffAccessErrorMessage(error) }
  }
}
