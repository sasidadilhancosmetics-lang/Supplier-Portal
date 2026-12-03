import { redirect } from "next/navigation";

export const instant = false;

/** Legacy catalogue URL — company items live on the OSF board. */
export default function LegacyCompanyCataloguePage() {
  redirect("/staff/osf");
}
