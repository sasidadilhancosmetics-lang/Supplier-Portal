import { Suspense, type ReactNode } from "react"

import { RouteLoading } from "@/components/route-loading"
import { requireStaffAreaPage } from "@/lib/auth/guards"

async function StaffAreaGate({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  // Area entry: ADMIN or STAFF. Fine-grained actions use requireStaffPermission().
  await requireStaffAreaPage()
  return children
}

/**
 * Keep the company sidebar mounted while staff destinations stream.
 * Auth stays enforced, but it must not block the shared shell.
 */
export default function StaffLayout({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  return (
    <Suspense fallback={<RouteLoading label="staff workspace" />}>
      <StaffAreaGate>{children}</StaffAreaGate>
    </Suspense>
  )
}
