import { redirect } from "next/navigation";

export const instant = false;

/** Products browse removed — OSF board is the company item working set. */
export default function ProductsPage() {
  redirect("/staff/osf");
}
