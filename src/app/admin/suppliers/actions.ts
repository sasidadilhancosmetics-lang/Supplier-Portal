"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isAuthorizationError } from "@/lib/auth/errors";
import { invitationErrorMessage } from "@/lib/invitations/errors";
import { createSupplierInvitation } from "@/lib/invitations/service";
import {
  changeSupplierStatus,
  createSupplier,
  linkPortalSupplierToCosmoDirectory,
  updateSupplierProfile,
} from "@/lib/suppliers/mutations";
import {
  isSupplierDomainError,
  supplierErrorMessage,
} from "@/lib/suppliers/errors";

export type ActionResult =
  | {
      ok: true;
      created?: { id: string; emailed?: boolean; acceptUrl?: string; inviteError?: string };
    }
  | { ok: false; error: string };

function toActionError(error: unknown): ActionResult {
  if (isAuthorizationError(error)) {
    return { ok: false, error: "You do not have permission to do that." };
  }
  return { ok: false, error: supplierErrorMessage(error) };
}

function formBoolean(value: FormDataEntryValue | null): boolean {
  return value === "on" || value === "true" || value === "1";
}

function formBrandIds(formData: FormData): string[] {
  return formData
    .getAll("brandIds")
    .map((value) => String(value))
    .filter((value) => value.length > 0);
}

function profileFromForm(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    contactName: String(formData.get("contactName") ?? ""),
    contactEmail: String(formData.get("contactEmail") ?? ""),
    contactPhone: String(formData.get("contactPhone") ?? ""),
    addressLine1: String(formData.get("addressLine1") ?? ""),
    addressLine2: String(formData.get("addressLine2") ?? ""),
    city: String(formData.get("city") ?? ""),
    region: String(formData.get("region") ?? ""),
    postalCode: String(formData.get("postalCode") ?? ""),
    country: String(formData.get("country") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    supportsAllBrands: formBoolean(formData.get("supportsAllBrands")),
    brandIds: formBrandIds(formData),
  };
}

export async function createSupplierAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const inviteEmail = String(formData.get("inviteEmail") ?? "").trim();
    const profile = profileFromForm(formData);
    // The email stands in for the company name until the supplier fills it in.
    const created = await createSupplier({ ...profile, name: profile.name.trim() || inviteEmail });
    revalidatePath("/admin/suppliers");
    if (!inviteEmail) redirect(`/admin/suppliers/${created.id}#items`);
    try {
      const { emailed, acceptUrl } = await createSupplierInvitation({
        supplierId: created.id,
        email: inviteEmail,
      });
      return { ok: true, created: { id: created.id, emailed, acceptUrl } };
    } catch (error) {
      // The supplier exists now, so report the failed invite instead of a failed create.
      return { ok: true, created: { id: created.id, inviteError: invitationErrorMessage(error) } };
    }
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      String((error as { digest?: string }).digest).startsWith("NEXT_REDIRECT")
    ) {
      throw error;
    }
    return toActionError(error);
  }
}

export async function updateSupplierAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const supplierId = String(formData.get("supplierId") ?? "");
    await updateSupplierProfile({
      supplierId,
      ...profileFromForm(formData),
    });
    revalidatePath("/admin/suppliers");
    revalidatePath(`/admin/suppliers/${supplierId}`);
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}

export async function changeSupplierStatusAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const supplierId = String(formData.get("supplierId") ?? "");
    const status = String(formData.get("status") ?? "");
    await changeSupplierStatus({ supplierId, status });
    revalidatePath("/admin/suppliers");
    revalidatePath(`/admin/suppliers/${supplierId}`);
    return { ok: true };
  } catch (error) {
    if (isSupplierDomainError(error) || isAuthorizationError(error)) {
      return toActionError(error);
    }
    return toActionError(error);
  }
}

export async function linkPortalSupplierToCosmoDirectoryAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const supplierId = String(formData.get("supplierId") ?? "");
    const expectedExternalRaw = formData.get("expectedExternalId");
    const expectedCodeRaw = formData.get("expectedCosmoSupplierCode");
    await linkPortalSupplierToCosmoDirectory({
      supplierId,
      cosmoSupplierId: String(formData.get("cosmoSupplierId") ?? ""),
      expectedExternalId:
        expectedExternalRaw == null || String(expectedExternalRaw) === ""
          ? null
          : String(expectedExternalRaw),
      expectedCosmoSupplierCode:
        expectedCodeRaw == null || String(expectedCodeRaw) === ""
          ? null
          : String(expectedCodeRaw),
      confirmChange:
        formData.get("confirmChange") === "true" ||
        formData.get("confirmChange") === "on" ||
        formData.get("confirmChange") === "1",
    });
    revalidatePath("/admin/suppliers");
    revalidatePath(`/admin/suppliers/${supplierId}`);
    revalidatePath("/staff/osf");
    revalidatePath("/staff/osf-imports");
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}
