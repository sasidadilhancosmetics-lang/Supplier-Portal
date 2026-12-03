import type { ReactNode } from "react";

import { OsfBoardBucketProvider } from "@/components/staff/osf-board-bucket";
import { requireStaffAreaPage } from "@/lib/auth/guards";
import { rethrowPageAuthError } from "@/lib/auth/page";

/**
 * One bucket provider for board + bucket (+ purchase history under /staff/osf).
 * Separate page providers caused clear/add to desync (FAB still showed counts).
 */
export default async function OsfSectionLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  let companyId: string;
  try {
    const user = await requireStaffAreaPage();
    companyId = user.companyId;
  } catch (error) {
    rethrowPageAuthError(error);
    throw error;
  }

  return (
    <OsfBoardBucketProvider companyId={companyId} showFab>
      {children}
    </OsfBoardBucketProvider>
  );
}
