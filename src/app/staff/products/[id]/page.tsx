import { redirect } from "next/navigation";

export const instant = false;

/** Product master browse/edit removed from nav — OSF board holds the working set. */
export default function ProductDetailPage() {
  redirect("/staff/osf");
}
