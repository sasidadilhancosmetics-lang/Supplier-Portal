import type { Metadata } from "next";

import { OsfBoardBucketView } from "@/components/staff/osf-board-bucket";
import { rethrowPageAuthError } from "@/lib/auth/page";
import { requireStaffPermission } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Request bucket",
  description: "Assign suppliers and quantities for selected OSF board items.",
};
export const instant = false;

export default async function OsfBoardBucketPage() {
  try {
    await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  } catch (error) {
    rethrowPageAuthError(error);
    throw error;
  }

  return <OsfBoardBucketView />;
}
