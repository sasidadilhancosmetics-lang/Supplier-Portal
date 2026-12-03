import { Suspense, type ReactNode } from "react"

import { RouteLoading } from "@/components/route-loading"
import { requireAdminPage } from "@/lib/auth/guards"

async function AdminAreaGate({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  await requireAdminPage()
  return children
}

/** Keep the company sidebar mounted while admin destinations stream. */
export default function AdminLayout({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  return (
    <Suspense fallback={<RouteLoading label="admin workspace" />}>
      <AdminAreaGate>{children}</AdminAreaGate>
    </Suspense>
  )
}
