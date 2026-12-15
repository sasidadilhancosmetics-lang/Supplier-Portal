import { Suspense, type ReactNode } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"

import { updateOwnSupplierProfileAction } from "@/app/supplier/profile/actions"
import { SupplierForm } from "@/components/admin/supplier-form"
import { SupplierStatusBadge } from "@/components/admin/supplier-status-badge"
import { RouteLoading } from "@/components/route-loading"
import { buttonVariants } from "@/components/ui/button"
import { requireSupplierIdentityPage } from "@/lib/auth/guards"
import { loadSupplierAccount } from "@/lib/auth/supplier-account"
import { getOwnSupplierProfile } from "@/lib/suppliers/supplier-self"
import { cn } from "@/lib/utils"

async function PendingSupplierDetails() {
  const { supplier } = await getOwnSupplierProfile()

  return (
    <SupplierForm
      action={updateOwnSupplierProfileAction}
      brands={[]}
      hideBrands
      submitLabel="Save details"
      defaults={supplier}
    />
  )
}

async function SupplierAreaGate({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  const user = await requireSupplierIdentityPage()

  const supplier = await loadSupplierAccount(user.supplierId!, user.companyId)

  if (!supplier) {
    redirect("/")
  }

  if (supplier.status !== "ACTIVE") {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">
              {supplier.name}
            </h1>
            <SupplierStatusBadge status={supplier.status} />
          </div>
          <p className="text-base leading-7 text-muted-foreground">
            {supplier.status === "PENDING_REVIEW"
              ? "Check your company details below and save. Requests and orders open once an admin activates your company."
              : supplier.status === "REJECTED"
                ? "This registration was rejected. Supplier business access remains blocked."
                : "This supplier company is inactive. Supplier business access is blocked."}
          </p>
        </div>
        {supplier.status === "REJECTED" && supplier.rejectionReason ? (
          <div className="rounded-lg border bg-muted px-4 py-3 text-sm leading-6">
            Reason: {supplier.rejectionReason}
          </div>
        ) : null}
        {supplier.status === "PENDING_REVIEW" ? <PendingSupplierDetails /> : null}
        <div className="flex flex-wrap gap-2">
          <Link
            href="/register/supplier/status"
            className={cn(buttonVariants({ className: "min-h-11" }))}
          >
            Registration status
          </Link>
          <Link
            href="/"
            className={cn(
              buttonVariants({ variant: "outline", className: "min-h-11" }),
            )}
          >
            Home
          </Link>
        </div>
      </div>
    )
  }

  return children
}

/** Keep the supplier sidebar mounted while destinations stream. */
export default function SupplierLayout({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  return (
    <Suspense fallback={<RouteLoading label="supplier workspace" />}>
      <SupplierAreaGate>{children}</SupplierAreaGate>
    </Suspense>
  )
}
