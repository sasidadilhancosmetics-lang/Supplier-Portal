import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { linkPortalSupplierToCosmoDirectoryAction } from "@/app/admin/suppliers/actions"
import { SupplierCosmoLinkForm } from "@/components/admin/supplier-cosmo-link-form"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { isAuthorizationError } from "@/lib/auth/errors"
import {
  listCosmoSupplierDirectoryForAdmin,
  listSuppliersForCosmoLinking,
} from "@/lib/suppliers/queries"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: "Link Cosmo suppliers",
  description: "Match registered portal suppliers to Cosmo OS suppliers.",
}

export const instant = false

type PageProps = { searchParams: Promise<{ supplier?: string }> }

async function Content({ searchParams }: PageProps) {
  const { supplier: selectedId } = await searchParams
  let suppliers
  try {
    suppliers = await listSuppliersForCosmoLinking()
  } catch (error) {
    if (isAuthorizationError(error)) notFound()
    throw error
  }
  const selected = selectedId ? suppliers.find((s) => s.id === selectedId) : null
  if (selectedId && !selected) notFound()

  if (selected) {
    const directory = await listCosmoSupplierDirectoryForAdmin()
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/staff/cosmo-suppliers" className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}>
            All suppliers
          </Link>
          <h2 className="text-xl font-semibold">{selected.name}</h2>
        </div>
        <SupplierCosmoLinkForm
          supplierId={selected.id}
          currentExternalId={selected.externalId}
          currentCode={selected.cosmoSupplierCode}
          entries={directory.entries}
          sync={directory.sync}
          action={linkPortalSupplierToCosmoDirectoryAction}
        />
      </div>
    )
  }

  if (!suppliers.length) {
    return <p className="text-sm text-muted-foreground">No active suppliers.</p>
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {suppliers.map((s) => (
        <Link
          key={s.id}
          href={`/staff/cosmo-suppliers?${new URLSearchParams({ supplier: s.id })}`}
          className="flex flex-col gap-2 rounded-xl border bg-card p-4 transition-colors hover:border-primary/50"
        >
          <span className="font-semibold [overflow-wrap:anywhere]">{s.name}</span>
          {s.externalId?.trim() ? (
            <Badge variant="outline">Linked{s.cosmoSupplierCode ? ` · ${s.cosmoSupplierCode}` : ""}</Badge>
          ) : (
            <Badge variant="outline">Not linked to Cosmo OS</Badge>
          )}
        </Link>
      ))}
    </div>
  )
}

export default function CosmoSuppliersPage({ searchParams }: PageProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Link Cosmo suppliers</h1>
        <p className="text-sm text-muted-foreground">
          Pick a registered supplier and match it to its Cosmo OS supplier. A supplier must be linked before orders can be placed.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
