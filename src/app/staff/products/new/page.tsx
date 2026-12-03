import { redirect } from "next/navigation";

/** Manual product create is unavailable; use the OSF board. */
export default function NewProductPage() {
  redirect("/staff/osf");
}
