import { redirect } from "next/navigation";

import { requireStaffAreaPage } from "@/lib/auth/guards";

/** Manual product create is unavailable; Staff order from OSF, Admin uses catalogue. */
export default async function NewProductPage() {
  const user = await requireStaffAreaPage();
  redirect(user.role === "ADMIN" ? "/staff/products" : "/staff/osf");
}
